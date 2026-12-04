import { useNavigate } from "react-router-dom";
import { date, dateTime, money, titleCase } from "../lib/format";
import { Avatar, Badge, DetailList, EmptyState, StatCard, Table } from "./ui";

// Workers (drivers + delivery partners) are paid by their employer outside the app; the panel shows it read-only.
const STATUS_LABEL = { requested: "Waiting", paid: "Paid", rejected: "Rejected", cancelled: "Cancelled" };
const STATUS_TONE = { requested: "amber", paid: "emerald", rejected: "rose", cancelled: "gray" };
const DETAILS_TONE = { pending: "amber", verified: "emerald", rejected: "rose" };
export const ROLE_LABEL = { driver: "Driver", delivery: "Delivery partner" };

export function WithdrawalStatus({ w }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge tone={STATUS_TONE[w.status]}>{STATUS_LABEL[w.status] || titleCase(w.status)}</Badge>
      {w.dispute?.open && <Badge tone="rose">Not received</Badge>}
      {!w.dispute?.open && w.dispute?.resolvedAt && <span className="text-[10px] text-gray-400">Problem resolved</span>}
    </div>
  );
}

const destinationText = (d) => (!d ? "—" : d.method === "upi" ? `UPI ${d.vpaMasked}` : `${d.accountMasked} · ${d.ifsc}`);

export function WithdrawalsTable({ rows, showPeople = true }) {
  const navigate = useNavigate();
  return (
    <Table
      rows={rows}
      onRowClick={showPeople ? (w) => w.worker?._id && navigate(`/users/${w.worker._id}`) : undefined}
      columns={[
        { key: "d", title: "Requested", render: (w) => <span className="whitespace-nowrap">{dateTime(w.createdAt)}</span> },
        ...(showPeople ? [
          { key: "w", title: "Worker", render: (w) => <div className="flex items-center gap-3"><Avatar src={w.worker?.avatarUrl} name={w.worker?.fullName} /><div><p className="font-bold text-gray-800">{w.worker?.fullName || "—"}</p><p className="text-[11px] text-gray-400">{ROLE_LABEL[w.role] || titleCase(w.role)}</p></div></div> },
          { key: "e", title: "Paid by", className: "hidden md:table-cell", render: (w) => w.employer?.fullName || "—" },
        ] : []),
        { key: "a", title: "Amount", render: (w) => <span className="font-semibold text-gray-800">{money(w.amount)}</span> },
        { key: "to", title: "To", className: "hidden lg:table-cell", render: (w) => <span className="font-mono text-[11px]">{destinationText(w.destination)}</span> },
        { key: "p", title: "Payment", className: "hidden md:table-cell", render: (w) => (w.status === "paid" ? <span className="text-[11px]">{titleCase(w.paidVia)} · {date(w.paidOn)}{w.reference ? <><br /><span className="font-mono">{w.reference}</span></> : null}</span> : w.status === "rejected" ? <span className="text-[11px] text-rose-500">{w.rejectReason}</span> : "—") },
        { key: "s", title: "Status", render: (w) => <WithdrawalStatus w={w} /> },
      ]}
      empty={<EmptyState icon="fa-solid fa-money-bill-transfer" title="No withdrawal requests" />}
    />
  );
}

// Wallet, payout details (masked) and withdrawal history for one worker.
export function WorkerWallet({ wallet, payoutDetails: d, withdrawals }) {
  const disputes = (withdrawals || []).filter((w) => w.dispute?.open);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Earned" value={money(wallet?.earned)} icon="fa-solid fa-coins" tone="green" />
        <StatCard label="Paid out" value={money(wallet?.paid)} icon="fa-solid fa-money-bill-transfer" tone="indigo" />
        <StatCard label="Requested" value={money(wallet?.pending)} icon="fa-solid fa-hourglass-half" tone="amber" />
        <StatCard label="Still owed" value={money(wallet?.available)} icon="fa-solid fa-wallet" tone="rose" />
      </div>
      {disputes.length > 0 && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200/60 rounded-lg px-3 py-2"><i className="fa-solid fa-triangle-exclamation mr-1" /> {disputes.length} payment(s) reported as not received.</p>}
      <div>
        <p className="card-label mb-2">Payout details</p>
        {d ? (
          <DetailList items={[
            ["Method", d.method === "upi" ? "UPI" : "Bank account"],
            ["Account holder", d.accountHolder],
            d.method === "upi" ? ["UPI ID", <span key="v" className="font-mono">{d.vpaMasked}</span>] : ["Account", <span key="a" className="font-mono">{d.accountMasked} · {d.ifsc}</span>],
            d.panMasked ? ["PAN", <span key="p" className="font-mono">{d.panMasked}</span>] : null,
            ["Status", <Badge key="s" tone={DETAILS_TONE[d.status]}>{titleCase(d.status)}</Badge>],
            d.reviewNote ? ["Note", d.reviewNote] : null,
          ]} />
        ) : <p className="text-xs text-gray-400">Not added yet.</p>}
        <p className="text-[11px] text-gray-400 mt-2">Full account numbers are shown only to the employer who pays this worker.</p>
      </div>
      <div>
        <p className="card-label mb-2">Withdrawals</p>
        <WithdrawalsTable rows={withdrawals || []} showPeople={false} />
      </div>
    </div>
  );
}
