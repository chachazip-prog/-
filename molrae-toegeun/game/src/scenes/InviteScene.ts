/**
 * T-175 동료 보내기(D-143): 모습(번호)과 프리셋 별명(번호)을 골라 일반 공유 링크로 보낸다.
 * 링크 = intoss://{app}/?inv={version}.{look}.{nick} — 숫자 코드만. 이름·회사 이름·토스 식별키·닉네임 없음. 보내는 쪽 보상 없음.
 * 모습은 기본 선택 없음(senderMustPickLook). 보내기·닫기는 같은 크기.
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { encodeInvite, helperNickKey, rememberOwn } from '../meta/invite';
import { getPlatform } from '../platform';
import { cloud, cloudInviteToken } from '../cloud';
import { color } from '../render/palette';
import { loadHelpers, saveHelpers } from '../state/progress';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';
import { ART, Toast, addArt } from '../ui/v4ui';
import { SceneKey } from './keys';

export class InviteScene extends Phaser.Scene {
  constructor() { super(SceneKey.Invite); }

  create(): void {
    const str = getStrings();
    const H = v4().helper;
    const ink = color('outline');
    const cx = LOGICAL_WIDTH / 2;
    this.cameras.main.setBackgroundColor(color('wall'));
    placeText(addPixelText(this, 0, 0, str.t('invite.title'), { role: 'body', color: ink }), cx, 14, 0.5, 0.5);
    placeText(addPixelText(this, 0, 0, str.t('invite.pick_look'), { role: 'label', color: ink }), cx, 34, 0.5, 0.5);
    const g = this.add.graphics();
    const toast = new Toast(this, LOGICAL_HEIGHT - 70);
    let look: number | null = null;
    let nick = 1;
    const looks = H.looks.slice(0, 6);
    const cells: { id: number; x: number; y: number }[] = [];
    looks.forEach((l, i) => {
      const x = 30 + (i % 3) * 44, y = 46 + Math.floor(i / 3) * 34;
      cells.push({ id: l.id, x, y });
      if (!addArt(this, x + 12, y + 12, ART.helperLook(l.id), 2)) {
        g.fillStyle(0xffffff, 1).fillRect(x, y, 24, 24);
        const t = addPixelText(this, 0, 0, String(l.id), { role: 'num', color: ink }).setDepth(3); placeText(t, x + 12, y + 12, 0.5, 0.5);
      }
    });
    const sel = this.add.graphics().setDepth(4);
    const drawSel = () => {
      sel.clear();
      const c = cells.find((q) => q.id === look);
      if (!c) return;
      const f = addArt(this, -100, -100, ['ui/helper_look_select', 'helper_look_select'], 4);
      if (f) { f.setPosition(c.x + 12, c.y + 12); selImg?.destroy(); selImg = f; } else sel.lineStyle(2, color('cool'), 1).strokeRect(c.x - 1, c.y - 1, 26, 26);
    };
    let selImg: Phaser.GameObjects.Image | null = null;
    placeText(addPixelText(this, 0, 0, str.t('invite.pick_nick'), { role: 'label', color: ink }), cx, 124, 0.5, 0.5);
    const prev = new UiButton(this, 14, 134, 24, 22, '◀', { depth: 10, style: 'normal', role: 'label' });
    const next = new UiButton(this, LOGICAL_WIDTH - 38, 134, 24, 22, '▶', { depth: 10, style: 'normal', role: 'label' });
    const nickT: UIText = addPixelText(this, 0, 0, '', { role: 'label', color: ink });
    const prevT: UIText = addPixelText(this, 0, 0, '', { role: 'body', color: ink });
    const refresh = () => {
      const name = str.t(helperNickKey(H, { look: look ?? 1, nick }));
      setPixelText(nickT, name); placeText(nickT, cx, 145, 0.5, 0.5);
      setPixelText(prevT, str.t('invite.preview', { helper: name })); placeText(prevT, cx, 170, 0.5, 0.5);
      send.setEnabled(look !== null);
      drawSel();
    };
    const note = addPixelText(this, 0, 0, str.t('invite.note'), { role: 'label', color: color('dark'), align: 'center', lineSpacing: 2 });
    setWrap(note, LOGICAL_WIDTH - 24); placeText(note, cx, 184, 0.5, 0);
    const send = new UiButton(this, 10, 232, LOGICAL_WIDTH - 20, 30, str.t('invite.send'), { depth: 10, style: 'normal' });
    const close = new UiButton(this, 10, 268, LOGICAL_WIDTH - 20, 30, str.t('invite.cancel'), { depth: 10, style: 'normal' });
    refresh();
    let busy = false;
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => {
      if (busy) return;
      const c = cells.find((q) => p.x >= q.x && p.x < q.x + 24 && p.y >= q.y && p.y < q.y + 24);
      if (c) { look = c.id; refresh(); return; }
      if (prev.contains(p.x, p.y)) { nick = nick <= 1 ? H.nicknameKeys.length : nick - 1; refresh(); return; }
      if (next.contains(p.x, p.y)) { nick = nick >= H.nicknameKeys.length ? 1 : nick + 1; refresh(); return; }
      if (close.contains(p.x, p.y)) { this.scene.start(SceneKey.Title, {}); return; }
      if (send.contains(p.x, p.y) && look !== null) {
        busy = true;
        const code = { look, nick };
        const plat = getPlatform();
        void (async () => {
          // T-216 양방향(서버 켜졌을 때만): 숫자 토큰을 덧붙임. 못 받으면 지금처럼 토큰 없는 링크
          const tok = await cloudInviteToken(code);
          const extra = tok ? `&${cloud().inviteTokenParam}=${tok}` : '';
          const link = await plat.share.createLink(`?${H.invite.queryParam}=${encodeInvite(H, code)}${extra}`);
          if (link) {
            const st = await loadHelpers(plat.storage, H.invite.storageKey);
            await saveHelpers(plat.storage, H.invite.storageKey, rememberOwn(st, H, code));
            await plat.share.shareText(`${str.t('invite.share_text')}\n${link}`);
          } else toast.show(str.t('shop.unavailable'));
          busy = false;
        })();
      }
    });
  }
}
