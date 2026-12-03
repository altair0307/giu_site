"use client";

import { useEffect, useState } from "react";
import { deviceEnabled, disableDevice, enableDevice, testDevice } from "./push-actions";

export function PushSettings({ publicKey }: { publicKey: string }) {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("기기 알림 설정을 확인하고 있습니다.");

  useEffect(() => {
    let current = true;
    async function load() {
      if (!publicKey) throw new Error("서버의 웹 푸시 설정을 준비하고 있습니다.");
      const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (appleMobile && !window.matchMedia("(display-mode: standalone)").matches) {
        throw new Error("아이폰·아이패드는 iOS 16.4 이상에서 공유 → 홈 화면에 추가 후, GIU 아이콘을 열어 알림을 켜주세요.");
      }
      if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
        throw new Error("이 브라우저는 웹 푸시를 지원하지 않습니다.");
      }
      await navigator.serviceWorker.register("/sw.js");
      const ready = await navigator.serviceWorker.ready;
      const sub = await ready.pushManager.getSubscription();
      const active = !!sub && await deviceEnabled(sub.endpoint);
      if (current) {
        setRegistration(ready);
        setEnabled(active);
        setNotice(Notification.permission === "denied" ? "휴대폰 또는 브라우저 설정에서 GIU 알림을 허용해주세요." : "");
      }
    }
    load().catch(error => { if (current) setNotice(error.message); });
    return () => { current = false; };
  }, [publicKey]);

  async function checkDisplay() {
    if (!registration) return;
    setBusy(true);
    try {
      await registration.showNotification("GIU 기기 표시 테스트", {
        body: "이 알림이 보이면 브라우저에서 휴대폰 알림을 표시할 수 있습니다.",
        icon: "/giu-192.png", data: { url: "/admin/settings" }
      });
      setNotice("이 기기에 직접 표시를 요청했습니다. 알림창을 내려 ‘GIU 기기 표시 테스트’를 확인해주세요.");
    } catch {
      setNotice("이 기기에서 알림을 표시하지 못했습니다. 휴대폰의 브라우저 앱 알림과 GIU 사이트 권한을 확인해주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function change(action: "enable" | "disable" | "test") {
    if (!registration) return;
    setBusy(true);
    let step = action === "test" ? "테스트 알림 발송" : action === "disable" ? "기기 알림 해제" : "알림 권한 확인";
    try {
      if (action === "enable" && await Notification.requestPermission() !== "granted") {
        setNotice("휴대폰 또는 브라우저 설정에서 GIU 알림을 허용해주세요.");
        return;
      }
      step = "기기 구독 확인";
      let sub = await registration.pushManager.getSubscription();
      if (action === "enable") {
        step = "브라우저 푸시 서비스 연결";
        if (sub && !await deviceEnabled(sub.endpoint)) {
          await sub.unsubscribe();
          sub = null;
        }
        sub ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
        step = "GIU 기기 등록";
        const result = await enableDevice(sub.toJSON());
        if (result.error) {
          setNotice(result.error);
          return;
        }
        setEnabled(true);
        setNotice("이 기기에서 대여 완료와 반납 요청 알림을 받습니다.");
      } else if (action === "disable") {
        if (sub) {
          step = "기기 알림 해제";
          await disableDevice(sub.endpoint);
          await sub.unsubscribe();
        }
        setEnabled(false);
        setNotice("이 기기 알림을 껐습니다.");
      } else if (sub) {
        step = "테스트 알림 발송";
        const result = await testDevice(sub.endpoint);
        if (result.status === "expired") {
          setEnabled(false);
          setNotice("푸시 서버에서 이 구독이 만료되었습니다. ‘이 기기에서 알림 받기’를 눌러 새로 등록해주세요.");
          return;
        }
        setNotice("푸시 서버가 접수했습니다. 이 브라우저에서 알림을 확인하고 있습니다.");
        if (typeof registration.getNotifications === "function") {
          for (let attempt = 0; attempt < 6; attempt++) {
            if ((await registration.getNotifications({ tag: result.tag })).length) {
              setNotice("이 브라우저의 알림 목록에서 테스트 알림을 확인했습니다. 휴대폰 알림창과 팝업 설정을 확인해주세요.");
              return;
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
        setNotice("푸시 서버 접수 후 이 브라우저에서 표시 여부를 확인하지 못했습니다. ‘기기 표시 테스트’로 알림창에 표시되는지 확인해주세요.");
      } else {
        setEnabled(false);
        setNotice("알림 받기를 다시 켜주세요.");
      }
    } catch {
      setNotice(`${step} 단계에서 실패했습니다. 잠시 후 다시 시도해주세요.`);
    } finally {
      setBusy(false);
    }
  }

  return <section className="section-block">
    <h3>운영진 휴대폰 알림</h3>
    <p>대여 완료와 반납 승인 요청을 이 기기에서 받습니다.</p>
    {registration && <div className="row-actions">
      <button type="button" className="secondary-button" disabled={busy} onClick={() => change(enabled ? "disable" : "enable")}>
        {enabled ? "이 기기 알림 끄기" : "이 기기에서 알림 받기"}
      </button>
      {enabled && <button type="button" className="ghost-button" disabled={busy} onClick={() => change("test")}>테스트 알림 보내기</button>}
      {enabled && <button type="button" className="ghost-button" disabled={busy} onClick={checkDisplay}>기기 표시 테스트</button>}
    </div>}
    <p aria-live="polite">{notice}</p>
  </section>;
}
