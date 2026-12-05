import { useEffect, useState } from "react";
import { useAction } from "../lib/hooks";
import { Badge, Card, ConfirmDialog } from "./ui";

// Which payment provider takes NEW payments (Razorpay or Cashfree) and whether it runs in production or sandbox.
// Only the super admin can change it. Keys live in the server's .env; this shows only whether each set is filled in.
const NAMES = { razorpay: "Razorpay", cashfree: "Cashfree" };
const ENV_KEYS = {
  razorpay: { test: "RAZORPAY_TEST_KEY_ID, RAZORPAY_TEST_KEY_SECRET, RAZORPAY_TEST_WEBHOOK_SECRET", live: "RAZORPAY_LIVE_KEY_ID, RAZORPAY_LIVE_KEY_SECRET, RAZORPAY_LIVE_WEBHOOK_SECRET" },
  cashfree: { test: "CASHFREE_TEST_APP_ID, CASHFREE_TEST_SECRET_KEY", live: "CASHFREE_LIVE_APP_ID, CASHFREE_LIVE_SECRET_KEY" },
};
const modeLabel = (mode) => (mode === "live" ? "Production" : "Sandbox");

function KeyStatus({ slot }) {
  if (!slot) return null;
  if (slot.problem) return <Badge tone="rose">{slot.problem}</Badge>;
  if (!slot.configured) return <Badge tone="gray">Keys not set</Badge>;
  return <Badge tone="emerald">Keys set{slot.webhook ? " · webhook ready" : ""}</Badge>;
}

export default function PaymentProviderCard({ payments, canChange }) {
  const action = useAction();
  const active = payments?.active || { gateway: "razorpay", mode: "test" };
  const [choice, setChoice] = useState(active);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { setChoice(active); }, [active.gateway, active.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!payments) return null;
  const providers = payments.providers || {};
  const slot = (g, m) => providers[g]?.[m];
  const ready = slot(choice.gateway, choice.mode)?.configured;
  const changed = choice.gateway !== active.gateway || choice.mode !== active.mode;
  const live = choice.mode === "live";

  return (
    <Card title="Payment provider" className="col-span-12">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <span className="text-sm text-gray-600">New payments go to</span>
        <Badge tone={active.mode === "live" ? "emerald" : "amber"}>{NAMES[active.gateway]} · {modeLabel(active.mode)}</Badge>
        {active.mode === "test" && <span className="text-[11px] text-amber-700">Sandbox: no real money moves.</span>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3" role="radiogroup" aria-label="Payment provider">
        {["razorpay", "cashfree"].map((g) => (
          <label key={g} className={`rounded-xl border p-4 cursor-pointer transition ${choice.gateway === g ? "border-blue-500 bg-blue-50/50 ring-1 ring-blue-500" : "border-gray-200 hover:border-gray-300"} ${canChange ? "" : "cursor-default opacity-90"}`}>
            <div className="flex items-center gap-2">
              <input type="radio" name="gateway" value={g} checked={choice.gateway === g} disabled={!canChange} onChange={() => setChoice({ ...choice, gateway: g })} />
              <span className="font-semibold text-gray-800">{NAMES[g]}</span>
              {active.gateway === g && <Badge tone="blue">In use</Badge>}
            </div>
            <div className="mt-3 space-y-1.5 text-xs">
              {["test", "live"].map((m) => (
                <div key={m} className="flex items-center justify-between gap-2">
                  <span className="text-gray-500">{modeLabel(m)}</span>
                  <KeyStatus slot={slot(g, m)} />
                </div>
              ))}
            </div>
          </label>
        ))}
      </div>

      <label className={`mt-4 flex items-start gap-3 ${canChange ? "cursor-pointer" : ""}`}>
        <input type="checkbox" className="mt-0.5" checked={live} disabled={!canChange} onChange={(e) => setChoice({ ...choice, mode: e.target.checked ? "live" : "test" })} />
        <span>
          <span className="text-sm font-medium text-gray-800">Production (real money)</span>
          <span className="block text-[11px] text-gray-400">Off = sandbox / test mode: checkout uses test cards and test UPI, nothing is charged.</span>
        </span>
      </label>

      {!ready && (
        <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 mt-4">
          <i className="fa-solid fa-key mr-1" /> {NAMES[choice.gateway]} {modeLabel(choice.mode).toLowerCase()} keys aren&apos;t in the server&apos;s .env yet. Add <code className="text-[11px]">{ENV_KEYS[choice.gateway][choice.mode]}</code> and restart the server, then switch.
        </p>
      )}

      <div className="text-[11px] text-gray-400 mt-4 space-y-1">
        <p>Payments already started stay with the provider they started with: they are still confirmed and refunded there after a switch.</p>
        <p>After a switch, vendors and shopkeepers verify their bank details once with the new provider (Profile → Payouts). Until they do, farmers pay them directly.</p>
        <p>Webhook URLs to set in each provider&apos;s dashboard: <code>{payments.webhooks?.razorpay}</code> (Razorpay) · <code>{payments.webhooks?.cashfree}</code> (Cashfree).</p>
      </div>

      {canChange ? (
        <div className="flex justify-end mt-4">
          <button type="button" className={live ? "btn-danger" : "btn-primary"} disabled={!changed || !ready || action.isPending} onClick={() => setConfirming(true)}>
            Switch to {NAMES[choice.gateway]} · {modeLabel(choice.mode)}
          </button>
        </div>
      ) : (
        <p className="text-[11px] text-gray-500 mt-4"><i className="fa-solid fa-lock mr-1" /> Only the super admin can change the payment provider.</p>
      )}

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Switch payments to ${NAMES[choice.gateway]} ${modeLabel(choice.mode).toLowerCase()}?`}
        tone={live ? "danger" : "primary"}
        confirmLabel="Switch"
        message={`${live ? "Real money will be charged. " : "No real money will be charged (sandbox). "}All new Premium purchases, booking and order payments will use ${NAMES[choice.gateway]}. Sellers without a verified ${NAMES[choice.gateway]} ${modeLabel(choice.mode).toLowerCase()} payout account can't be paid online until they verify. This is recorded in the audit log.`}
        onConfirm={() => action.mutateAsync({ path: "/settings", method: "PUT", body: { paymentGateway: choice.gateway, paymentLive: live }, throwOnly: true })}
      />
    </Card>
  );
}
