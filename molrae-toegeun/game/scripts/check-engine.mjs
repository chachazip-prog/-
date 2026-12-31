// BUG-110: 배포용 Phaser(phaser-custom)에 없는 기능을 src에서 쓰면 실패. 개발 서버·타입 검사로는 드러나지 않고 배포본에서만 게임이 멈춘다.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ADD = ['graphics', 'image', 'sprite', 'text', 'rectangle', 'bitmapText', 'renderTexture', 'existing', 'displayList'];
const LOAD = ['atlas', 'audio', 'image', 'json', 'on', 'once', 'off', 'start', 'isLoading', 'setPath', 'setBaseURL', 'addFile', 'totalFailed'];
const BAD = [
  [/\.tweens\b/, '트윈 없음 → render/animate.ts의 animate()'],
  [/\.(physics|matter|lights)\.\w/, '물리·조명 플러그인 없음'],
  [/\.input\.(keyboard|gamepad)\b/, '키보드·게임패드 플러그인 없음 → window 이벤트'],
  [new RegExp(`\\b(?:this|s|sc|scene|S)\\.add\\.(?!(?:${ADD.join('|')})\\b)\\w+\\(`), 'phaser-custom에 없는 this.add 종류'],
  [new RegExp(`\\.load\\.(?!(?:${LOAD.join('|')})\\b)\\w+\\(`), 'phaser-custom에 없는 this.load 종류'],
];
let bad = 0, n = 0;
for (const f of readdirSync('src', { recursive: true })) {
  if (!String(f).endsWith('.ts')) continue;
  n++;
  readFileSync(join('src', String(f)), 'utf8').split('\n').forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '');
    if (/^\s*(\*|\/\*)/.test(code)) return;
    for (const [re, why] of BAD) if (re.test(code)) { bad++; console.log(`FAIL src/${f}:${i + 1} ${why}`); }
  });
}
console.log(bad ? `엔진 기능 점검 실패 ${bad}건` : `OK 엔진 기능 점검(${n}파일)`);
process.exit(bad ? 1 : 0);
