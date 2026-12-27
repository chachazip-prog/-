// 통합모니터: 슬랙·지메일·카카오톡 알림과 모든 계정의 오늘 일정을 한 위젯에 모은다. (Scriptable용)
// - 단축어 자동화가 이 스크립트를 부르면 알림 1건을 저장한다. 입력: 첫 줄 = 앱 이름, 둘째 줄부터 = 알림 내용
// - 위젯에서 실행되면 화면을 그린다. 앱에서 직접 실행하면 미리보기를 띄운다.
// 데이터는 이 아이폰 안에만 저장되고 외부로 전송하지 않는다.

const KEEP_DAYS = 2;
const APPS = [
  { id: "슬랙", url: "slack://", color: "#A23BA8" },
  { id: "지메일", url: "googlegmail://", color: "#D93025" },
  { id: "캘린더", url: "calshow://", color: "#1A73E8" },
  { id: "카카오톡", url: "kakaotalk://", color: "#C79A00" },
];
const INK = Color.dynamic(new Color("#16181D"), new Color("#F2F4F8"));
const SOFT = Color.dynamic(new Color("#5A606C"), new Color("#A8AFBD"));
const GROUND = Color.dynamic(new Color("#FFFFFF"), new Color("#16181D"));
const BOX = Color.dynamic(new Color("#EEF0F4"), new Color("#262A33"));

const fm = FileManager.local();
const DIR = fm.joinPath(fm.documentsDirectory(), "통합모니터-알림");
if (!fm.fileExists(DIR)) fm.createDirectory(DIR, true);

// 알림마다 파일을 따로 만든다. 여러 알림이 동시에 와도 서로 덮어쓰지 않는다.
function record(input) {
  const lines = (typeof input === "string" ? input : JSON.stringify(input)).split("\n");
  const app = APPS.find(a => a.id === lines[0].trim());
  const text = (app ? lines.slice(1) : lines).map(s => s.trim()).filter(Boolean).join(" · ");
  const now = Date.now();
  const item = { app: app ? app.id : "기타", text: (text || "새 알림").slice(0, 300), time: now };
  fm.writeString(fm.joinPath(DIR, `${now}-${UUID.string()}.json`), JSON.stringify(item));
  for (const name of fm.listContents(DIR))
    if (parseInt(name) < now - KEEP_DAYS * 86400000) fm.remove(fm.joinPath(DIR, name));
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function todayAlerts() {
  const out = [];
  for (const name of fm.listContents(DIR)) {
    if (!(parseInt(name) >= startOfToday())) continue;
    try {
      out.push(JSON.parse(fm.readString(fm.joinPath(DIR, name))));
    } catch (e) {} // 쓰는 중인 파일은 다음 갱신에서 읽는다
  }
  return out.sort((a, b) => b.time - a.time);
}

// 아이폰 캘린더에 등록된 모든 계정에서 오늘 남은 일정. 권한이 없으면 null
async function remainingEvents() {
  try {
    const now = new Date(), seen = new Set();
    return (await CalendarEvent.today([]))
      .filter(e => e.isAllDay || e.endDate > now)
      .sort((a, b) => (b.isAllDay ? 1 : 0) - (a.isAllDay ? 1 : 0) || a.startDate - b.startDate)
      .filter(e => { // 여러 계정에 함께 들어온 같은 일정은 한 번만
        const key = `${e.title}|${e.startDate.getTime()}|${e.endDate.getTime()}`;
        return !seen.has(key) && seen.add(key);
      });
  } catch (e) {
    return null;
  }
}

function clock(date) {
  const f = new DateFormatter();
  f.dateFormat = "HH:mm";
  return f.string(date);
}

function label(stack, text, size, color, bold) {
  const t = stack.addText(String(text));
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  return t;
}

function chip(parent, app, count, width, height) {
  const s = parent.addStack();
  s.layoutVertically();
  s.size = new Size(width, height);
  s.backgroundColor = BOX;
  s.cornerRadius = 10;
  s.url = app.url;
  for (const [text, size, color, bold] of [[count, 18, INK, true], [app.id, 11, SOFT, false]]) {
    const r = s.addStack();
    r.size = new Size(width, 0);
    r.addSpacer();
    label(r, text, size, color, bold);
    r.addSpacer();
  }
}

function row(parent, r) {
  const s = parent.addStack();
  s.centerAlignContent();
  s.spacing = 6;
  s.url = r.url;
  label(s, r.name, 12, new Color(r.color), true);
  label(s, r.text, 13, INK, false);
  s.addSpacer();
  label(s, r.time, 11, SOFT, false);
}

async function build(family) {
  const alerts = todayAlerts(), events = await remainingEvents();
  const w = new ListWidget();
  w.backgroundColor = GROUND;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60000); // 희망 시각일 뿐, 실제 갱신은 iOS가 정한다

  const count = a => a.id !== "캘린더" ? alerts.filter(x => x.app === a.id).length : events ? events.length : "-";
  const small = family === "small";
  for (const group of small ? [APPS.slice(0, 2), APPS.slice(2)] : [APPS]) {
    const line = w.addStack();
    line.spacing = 6;
    for (const a of group) chip(line, a, count(a), small ? 60 : 70, small ? 54 : 44);
    w.addSpacer(6);
  }
  if (small) return w;

  const max = family === "large" ? 11 : 3;
  const cal = APPS[2];
  const plans = events
    ? events.map(e => ({ name: "일정", text: e.title || "(제목 없음)", time: e.isAllDay ? "종일" : clock(e.startDate), color: cal.color, url: cal.url }))
    : [{ name: "일정", text: "앱에서 한 번 실행해 캘린더를 켜세요", time: "", color: cal.color, url: URLScheme.forRunningScript() }];
  const news = alerts.map(x => {
    const a = APPS.find(y => y.id === x.app) || { color: "#7A808C" };
    return { name: x.app, text: x.text, time: clock(new Date(x.time)), color: a.color, url: a.url };
  });
  // 일정이 알림을 밀어내지 않게 자리를 나눈다. 알림이 적으면 일정이 남은 자리를 쓴다.
  const forPlans = Math.max(family === "large" ? 4 : 1, max - news.length);
  const rows = [...plans.slice(0, forPlans)];
  rows.push(...news.slice(0, max - rows.length));
  if (!rows.length) label(w, "오늘 온 알림과 남은 일정이 없습니다", 13, SOFT, false);
  rows.forEach((r, i) => {
    if (i) w.addSpacer(family === "large" ? 7 : 4);
    row(w, r);
  });
  w.addSpacer();
  return w;
}

if (args.shortcutParameter != null) {
  record(args.shortcutParameter);
} else if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily));
} else {
  await (await build("large")).presentLarge();
}
Script.complete();
