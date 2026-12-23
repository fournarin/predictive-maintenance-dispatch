import "./control.css";

/** The page's own shape while it is read, so nothing jumps when it comes (ADR-158). */
export default function Loading() {
  return (
    <div className="v3 v3-desk" aria-busy="true">
      <div className="v3-top" />
      <div className="ctl">
        <p className="sr-only" role="status">
          กำลังโหลดภาพรวม
        </p>
        <div className="ctl-main" aria-hidden="true">
          <div className="ctl-floor ctl-wait floor" />
          <div className="ctl-card ctl-wait" />
          <div className="ctl-card ctl-wait" />
        </div>
        <div className="ctl-side" aria-hidden="true">
          <div className="ctl-ask ctl-wait" />
          <div className="ctl-next ctl-wait" />
        </div>
      </div>
    </div>
  );
}
