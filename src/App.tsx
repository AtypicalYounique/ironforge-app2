import { useMemo, useRef, useState } from "react";
import "./styles.css";
import { BRAND } from "./brand";

const TITLE_PRE = "Ironforge ";
const TITLE_HL = "plan";
const TITLE_POST = " & cost estimator";
const SUB =
  "Estimate your monthly Ironforge bill across free, hobby $49, scale $249, and business $999 tiers based on Solana request volume, RPC endpoints needed, and team size. Overages run a flat $3 per million requests.";

type Plan = "free" | "hobby" | "scale" | "business";
type Routing = "single" | "sequential" | "parallel";

type PlanInfo = {
  key: Plan;
  name: string;
  baseCost: number;
  baseCostLabel: string;
  requestLimit: number;
  endpointLimit: number;
  endpointLabel: string;
  teamLimit: number;
  blurb: string;
};

const PLANS: Record<Plan, PlanInfo> = {
  free: {
    key: "free",
    name: "free",
    baseCost: 0,
    baseCostLabel: "$0/mo",
    requestLimit: 100_000,
    endpointLimit: 2,
    endpointLabel: "2",
    teamLimit: 1,
    blurb: "100k requests, 2 RPC Endpoints, 1 seat, Discord support.",
  },
  hobby: {
    key: "hobby",
    name: "hobby",
    baseCost: 49,
    baseCostLabel: "$49/mo",
    requestLimit: 1_000_000,
    endpointLimit: 3,
    endpointLabel: "3",
    teamLimit: 2,
    blurb: "1M requests then $3/M overage, 3 RPC Endpoints, 2 seats, Discord support.",
  },
  scale: {
    key: "scale",
    name: "scale (most popular)",
    baseCost: 249,
    baseCostLabel: "$249/mo",
    requestLimit: 250_000_000,
    endpointLimit: Infinity,
    endpointLabel: "unlimited",
    teamLimit: 10,
    blurb: "250M requests then $3/M overage, unlimited RPC Endpoints, 10 seats, Email support.",
  },
  business: {
    key: "business",
    name: "business",
    baseCost: 999,
    baseCostLabel: "$999/mo",
    requestLimit: 750_000_000,
    endpointLimit: Infinity,
    endpointLabel: "unlimited",
    teamLimit: 20,
    blurb:
      "750M requests then $3/M overage, unlimited endpoints, 20 seats, RPC Colocation, 99.95% SLA, Slack/Telegram support.",
  },
};

const OVERAGE_RATE_USD_PER_1M = 3;

const ROUTING_LABEL: Record<Routing, string> = {
  single: "Single endpoint",
  sequential: "Sequential failover",
  parallel: "Parallel routing (3 RPCs raced)",
};

const ROUTING_MULTIPLIER: Record<Routing, number> = {
  single: 1,
  sequential: 1,
  parallel: 3,
};

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return Math.round(n).toLocaleString();
}
function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(2) + "B";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return Math.round(n).toLocaleString();
}
function fmtUSD(n: number): string {
  if (!Number.isFinite(n)) return "$0.00";
  if (n >= 1000) return "$" + Math.round(n).toLocaleString();
  if (n >= 1) return "$" + n.toFixed(2);
  return "$" + n.toFixed(4);
}

function App() {
  const [dailyRequests, setDailyRequests] = useState<number>(200_000);
  const [endpoints, setEndpoints] = useState<number>(3);
  const [teamMembers, setTeamMembers] = useState<number>(4);
  const [routing, setRouting] = useState<Routing>("sequential");
  const [plan, setPlan] = useState<Plan>("scale");
  const [colocation, setColocation] = useState<boolean>(false);
  const [showHow, setShowHow] = useState<boolean>(false);
  const [toast, setToast] = useState(false);
  const [showResult, setShowResult] = useState<boolean>(true);
  const ref = useRef<HTMLDivElement | null>(null);

  const planInfo = PLANS[plan];
  const routingMult = ROUTING_MULTIPLIER[routing];

  const monthlyRequests = useMemo(
    () => dailyRequests * 30 * routingMult,
    [dailyRequests, routingMult]
  );
  const requestsWithinPlan = useMemo(
    () => Math.min(planInfo.requestLimit, monthlyRequests),
    [planInfo.requestLimit, monthlyRequests]
  );
  const overageRequests = useMemo(
    () => Math.max(0, monthlyRequests - planInfo.requestLimit),
    [monthlyRequests, planInfo.requestLimit]
  );
  const overageCost = useMemo(
    () => (plan === "free" ? 0 : (overageRequests / 1_000_000) * OVERAGE_RATE_USD_PER_1M),
    [plan, overageRequests]
  );
  const totalCost = useMemo(
    () => planInfo.baseCost + overageCost,
    [planInfo.baseCost, overageCost]
  );

  const endpointOver = endpoints > planInfo.endpointLimit;
  const teamOver = teamMembers > planInfo.teamLimit;
  const colocationActive = plan === "business" && colocation;
  const colocationWarn = colocation && plan !== "business";

  const planLimitPct = Math.min(
    100,
    Math.round((requestsWithinPlan / planInfo.requestLimit) * 100)
  );

  // Plan recommendation:
  //  - smallest plan whose request limit >= monthlyRequests * 1.2 (20% headroom),
  //    AND endpoint and team limits cover usage.
  //  - If overage > 20% of base, recommend next plan up.
  const recommendation = useMemo(() => {
    const order: Plan[] = ["free", "hobby", "scale", "business"];
    let best: Plan = "business";
    for (const p of order) {
      const info = PLANS[p];
      if (
        monthlyRequests * 1.2 <= info.requestLimit &&
        endpoints <= info.endpointLimit &&
        teamMembers <= info.teamLimit
      ) {
        best = p;
        break;
      }
    }
    if (plan !== "free" && overageCost > planInfo.baseCost * 0.2 && plan !== "business") {
      const idx = order.indexOf(plan);
      if (idx >= 0 && idx < order.length - 1) {
        const next = order[idx + 1];
        if (PLANS[next].requestLimit > planInfo.requestLimit) {
          best = next;
        }
      }
    }
    const suggested = PLANS[best];
    const suggestedOverage = Math.max(0, monthlyRequests - suggested.requestLimit);
    const suggestedOverageCost =
      suggested.key === "free" ? 0 : (suggestedOverage / 1_000_000) * OVERAGE_RATE_USD_PER_1M;
    const suggestedTotal = suggested.baseCost + suggestedOverageCost;
    const savings = totalCost - suggestedTotal;
    return {
      bestKey: best,
      suggested,
      suggestedTotal,
      savings,
      sameAsCurrent: best === plan,
    };
  }, [monthlyRequests, endpoints, teamMembers, plan, planInfo, totalCost, overageCost]);

  const brief = useMemo(() => {
    const lines: string[] = [];
    lines.push("Ironforge · Plan & Cost Estimate");
    lines.push("");
    lines.push("Inputs:");
    lines.push(`  - Plan tier: ${planInfo.name} (${planInfo.baseCostLabel})`);
    lines.push(`  - Daily Solana RPC requests: ${fmtNum(dailyRequests)}`);
    lines.push(`  - Routing strategy: ${ROUTING_LABEL[routing]} (request multiplier ${routingMult}x)`);
    lines.push(`  - RPC endpoints needed: ${endpoints}`);
    lines.push(`  - Team members: ${teamMembers}`);
    lines.push(`  - RPC Colocation: ${colocation ? "on" : "off"}${colocationWarn ? " (only on business)" : ""}`);
    lines.push("");
    lines.push("Modeled monthly volume:");
    lines.push(`  - Effective monthly requests: ${fmtCompact(monthlyRequests)}`);
    lines.push(`  - Plan request limit: ${fmtCompact(planInfo.requestLimit)}`);
    lines.push(`  - Within plan: ${fmtCompact(requestsWithinPlan)}`);
    lines.push(`  - Overage: ${fmtCompact(overageRequests)} requests`);
    lines.push("");
    lines.push("Cost:");
    lines.push(`  - Plan base cost: ${fmtUSD(planInfo.baseCost)}`);
    lines.push(`  - Overage cost at $3 per million: ${fmtUSD(overageCost)}`);
    lines.push(`  - Estimated total monthly: ${fmtUSD(totalCost)}`);
    lines.push("");
    lines.push("Limits check:");
    lines.push(
      `  - RPC Endpoints: ${endpoints} of ${planInfo.endpointLabel}${endpointOver ? " (over plan limit)" : ""}`
    );
    lines.push(
      `  - Team members: ${teamMembers} of ${planInfo.teamLimit}${teamOver ? " (over plan limit)" : ""}`
    );
    if (colocationWarn) lines.push("  - RPC Colocation is only included on the business tier.");
    lines.push("");
    if (recommendation.sameAsCurrent) {
      lines.push(
        `Plan recommendation: ${planInfo.name} looks right-sized for your modeled volume (${fmtCompact(monthlyRequests)} req/mo, ${endpoints} endpoints, ${teamMembers} seats).`
      );
    } else {
      lines.push(
        `Plan recommendation: ${recommendation.suggested.name} (${recommendation.suggested.baseCostLabel}) likely fits better. Estimated monthly: ${fmtUSD(recommendation.suggestedTotal)} vs your current ${fmtUSD(totalCost)}.`
      );
    }
    lines.push("");
    lines.push(
      "Notes: Overage is a flat $3 per million requests on hobby, scale, and business. Parallel RPC Routing races 3 RPCs and consumes 3x request volume. RPC Colocation is included only on business. Source: ironforge.sanctum.so/pricing."
    );
    return lines.join("\n");
  }, [
    planInfo,
    dailyRequests,
    routing,
    routingMult,
    endpoints,
    teamMembers,
    colocation,
    colocationWarn,
    monthlyRequests,
    requestsWithinPlan,
    overageRequests,
    overageCost,
    totalCost,
    endpointOver,
    teamOver,
    recommendation,
  ]);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setToast(true);
      setTimeout(() => setToast(false), 1600);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = brief;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setToast(true);
      setTimeout(() => setToast(false), 1600);
    }
  };

  const onRecalc = () => {
    setShowResult(true);
    setTimeout(
      () => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50
    );
  };

  return (
    <div className="wrap">
      <header className="brand-bar">
        <a
          href={BRAND.homepage}
          target="_blank"
          rel="noopener noreferrer"
          className="brand-logo"
          aria-label={BRAND.company}
          dangerouslySetInnerHTML={{ __html: BRAND.logoSvg }}
        />
        <span className="brand-chip">Independent estimator</span>
      </header>
      <div className="eyebrow">For Solana teams modeling Ironforge cost · estimator v1</div>
      <h1>
        {TITLE_PRE}
        <span className="hl">{TITLE_HL}</span>
        {TITLE_POST}
      </h1>
      <p className="lede">{SUB}</p>

      <div className="card">
        <div className="row">
          <div>
            <label>
              Daily Solana RPC requests: <span className="num">{fmtNum(dailyRequests)}</span>
            </label>
            <input
              type="range"
              min={1_000}
              max={100_000_000}
              step={1_000}
              value={dailyRequests}
              onChange={(e) => setDailyRequests(+e.target.value)}
            />
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 4 }}>
              Solana methods like getAccountInfo, getTransaction, getSignaturesForAddress, getProgramAccounts, sendTransaction.
            </div>
          </div>
          <div>
            <label>
              RPC Endpoints needed: <span className="num">{endpoints}</span>
            </label>
            <input
              type="range"
              min={1}
              max={50}
              step={1}
              value={endpoints}
              onChange={(e) => setEndpoints(+e.target.value)}
            />
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 4 }}>
              Separate keys for separate apps and clients. free 2, hobby 3, scale and business unlimited.
            </div>
          </div>
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          <div>
            <label>
              Team members: <span className="num">{teamMembers}</span>
            </label>
            <input
              type="range"
              min={1}
              max={50}
              step={1}
              value={teamMembers}
              onChange={(e) => setTeamMembers(+e.target.value)}
            />
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 4 }}>
              free 1, hobby 2, scale 10, business 20.
            </div>
          </div>
          <div>
            <label>Routing strategy</label>
            <div className="pillgroup">
              {(["single", "sequential", "parallel"] as Routing[]).map((r) => (
                <button
                  key={r}
                  className={"pill " + (routing === r ? "active" : "")}
                  onClick={() => setRouting(r)}
                  type="button"
                >
                  {ROUTING_LABEL[r]}
                </button>
              ))}
            </div>
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
              Single and Sequential consume 1x requests. Parallel races 3 RPCs and consumes 3x requests.
            </div>
          </div>
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          <div>
            <label>Plan tier</label>
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as Plan)}
              style={{
                background: "transparent",
                border: "1px solid rgba(255,255,255,0.18)",
                borderRadius: 10,
                padding: "10px 12px",
                color: "var(--text, #fff)",
                fontFamily: "inherit",
                fontSize: 14,
                width: "100%",
                marginTop: 4,
              }}
            >
              <option value="free">free ($0/mo, 100k req)</option>
              <option value="hobby">hobby ($49/mo, 1M req)</option>
              <option value="scale">scale ($249/mo, 250M req)</option>
              <option value="business">business ($999/mo, 750M req)</option>
            </select>
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
              Overage is flat $3 per million on hobby, scale, and business.
            </div>
          </div>
          <div>
            <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
              <input
                type="checkbox"
                checked={colocation}
                onChange={(e) => setColocation(e.target.checked)}
              />
              <span>RPC Colocation (business tier only)</span>
            </label>
            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
              Dedicated RPC nodes inside Ironforge's network. Included on business $999/mo only.
              {colocationWarn && (
                <>
                  <br />
                  <span style={{ color: "#ff8a8a" }}>Selected, but not available on {planInfo.name}.</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={onRecalc}>
            Recalculate
          </button>
        </div>
      </div>

      {showResult && (
        <div ref={ref}>
          <div className="row3">
            <div className="card tight">
              <div className="eyebrow">Effective monthly requests</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>
                {fmtCompact(monthlyRequests)}
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                {fmtNum(dailyRequests)} req/day × 30 × {routingMult}x ({ROUTING_LABEL[routing]})
              </div>
            </div>
            <div className="card tight">
              <div className="eyebrow">Plan request limit</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>
                {fmtCompact(planInfo.requestLimit)}
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                {planInfo.name} tier ceiling. Above this, $3 per million overage applies.
              </div>
            </div>
            <div className="card tight">
              <div className="eyebrow">Within plan</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>
                {fmtCompact(requestsWithinPlan)}
              </div>
              <div className="meter">
                <div
                  style={{
                    width: planLimitPct + "%",
                    background: "var(--accent, #7C3AED)",
                  }}
                />
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                {planLimitPct}% of plan ceiling.
              </div>
            </div>
          </div>

          <div className="row">
            <div className="card tight">
              <div className="eyebrow">Overage requests</div>
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 700,
                  marginTop: 6,
                  color: overageRequests > 0 ? "#ff8a8a" : "var(--muted)",
                }}
              >
                {fmtCompact(overageRequests)}
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                {overageRequests > 0
                  ? `Billed at $3 per million on ${planInfo.name}.`
                  : "No overage at this volume."}
              </div>
            </div>
            <div className="card tight">
              <div className="eyebrow">Overage cost</div>
              <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6 }}>
                {fmtUSD(overageCost)}
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                {fmtCompact(overageRequests)} req / 1M × $3
              </div>
            </div>
          </div>

          <div className="row">
            <div className="card tight">
              <div className="eyebrow">Plan base cost</div>
              <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6 }}>
                {fmtUSD(planInfo.baseCost)}
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                {planInfo.baseCostLabel}. {planInfo.blurb}
              </div>
            </div>
            <div className="card tight">
              <div className="eyebrow">Estimated total monthly</div>
              <div
                style={{
                  fontSize: 32,
                  fontWeight: 800,
                  marginTop: 6,
                  color: "var(--accent, #7C3AED)",
                }}
              >
                {fmtUSD(totalCost)}
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                base + overage. Overage rate is flat $3 per million across hobby, scale, and business.
              </div>
            </div>
          </div>

          <div className="card">
            <h2>Limits check</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span>RPC Endpoints</span>
                <span
                  className="num"
                  style={{ color: endpointOver ? "#ff8a8a" : "var(--muted)" }}
                >
                  {endpoints} of {planInfo.endpointLabel}
                  {endpointOver ? " (over plan limit)" : ""}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span>Team members</span>
                <span
                  className="num"
                  style={{ color: teamOver ? "#ff8a8a" : "var(--muted)" }}
                >
                  {teamMembers} of {planInfo.teamLimit}
                  {teamOver ? " (over plan limit)" : ""}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span>RPC Colocation</span>
                <span
                  className="num"
                  style={{ color: colocationWarn ? "#ff8a8a" : "var(--muted)" }}
                >
                  {colocationActive
                    ? "included on business"
                    : colocationWarn
                    ? `not available on ${planInfo.name}`
                    : "off"}
                </span>
              </div>
            </div>
          </div>

          <div className="card">
            <h2>Plan recommendation</h2>
            <div style={{ fontSize: 14, lineHeight: 1.6 }}>
              {recommendation.sameAsCurrent
                ? `${planInfo.name} looks right-sized for your modeled volume (${fmtCompact(
                    monthlyRequests
                  )} req/mo, ${endpoints} endpoints, ${teamMembers} seats).`
                : `${recommendation.suggested.name} (${recommendation.suggested.baseCostLabel}) likely fits better at this volume. Estimated monthly: ${fmtUSD(
                    recommendation.suggestedTotal
                  )} vs your current ${fmtUSD(totalCost)}.`}
            </div>
            {!recommendation.sameAsCurrent && recommendation.savings > 0 && (
              <div style={{ marginTop: 8, fontSize: 13, color: "#4ade80" }}>
                Estimated savings: {fmtUSD(recommendation.savings)}/mo at this volume.
              </div>
            )}

            <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              {(["free", "hobby", "scale", "business"] as Plan[]).map((p) => {
                const info = PLANS[p];
                const fit = recommendation.bestKey === p;
                return (
                  <div
                    key={p}
                    style={{
                      border: fit
                        ? "1px solid rgba(167, 139, 250, 0.55)"
                        : "1px solid rgba(255,255,255,0.10)",
                      borderRadius: 13,
                      padding: 14,
                      background: fit ? "rgba(167, 139, 250, 0.06)" : "transparent",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <strong style={{ fontSize: 16 }}>
                        {info.name}
                        {fit && (
                          <span
                            className="brand-chip"
                            style={{ marginLeft: 10, fontSize: 11 }}
                          >
                            your fit
                          </span>
                        )}
                      </strong>
                      <span className="num">{info.baseCostLabel}</span>
                    </div>
                    <div style={{ color: "var(--muted)", fontSize: 13, marginTop: 6, lineHeight: 1.5 }}>
                      {info.blurb}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 12 }}>
              Source:{" "}
              <a
                href="https://www.ironforge.sanctum.so/pricing"
                target="_blank"
                rel="noopener noreferrer"
              >
                Ironforge pricing
              </a>
              .
            </div>
          </div>

          <div className="card">
            <button
              className="btn secondary"
              onClick={() => setShowHow((v) => !v)}
              type="button"
            >
              {showHow ? "Hide" : "Show"} how costs work
            </button>
            {showHow && (
              <div
                style={{
                  marginTop: 12,
                  color: "var(--muted)",
                  fontSize: 14,
                  lineHeight: 1.6,
                }}
              >
                <ol style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8 }}>
                  <li>
                    <strong>Effective monthly requests</strong> = daily requests × 30 × routing multiplier. Single and Sequential are 1x. Parallel routing races 3 RPCs and is 3x.
                  </li>
                  <li>
                    <strong>Plan request limits:</strong> free 100k, hobby 1M, scale 250M, business 750M.
                  </li>
                  <li>
                    <strong>Overage</strong> is flat $3 per million requests above the plan limit on hobby, scale, and business. free does not have paid overage.
                  </li>
                  <li>
                    <strong>RPC Endpoint limits:</strong> free 2, hobby 3, scale and business unlimited.
                  </li>
                  <li>
                    <strong>Team member limits:</strong> free 1, hobby 2, scale 10, business 20.
                  </li>
                  <li>
                    <strong>RPC Colocation</strong> (your dedicated Solana RPC nodes inside Ironforge's network) is included on business only.
                  </li>
                  <li>
                    <strong>Reliability SLA</strong> 99.95% and Slack/Telegram support are included on business only.
                  </li>
                  <li>
                    Source:{" "}
                    <a
                      href="https://www.ironforge.sanctum.so/pricing"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ironforge pricing
                    </a>
                    .
                  </li>
                </ol>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Disclaimer</h2>
            <div style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
              This is an independent directional estimator. Real Ironforge cost depends on your actual Solana method mix (heavy getProgramAccounts pages with memcmp filters cost the same per request as a getSlot, but differ in node load), parallel-routing race behavior, RPC Colocation footprint, and any custom business terms. For production planning, log into the Ironforge dashboard and read the per-method request and CU report after a representative week.
            </div>
          </div>

          <div className="card actions-card">
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={onCopy}>
                Copy estimate brief
              </button>
              <button className="btn secondary" onClick={() => window.print()}>
                Print this estimate
              </button>
            </div>
          </div>

          <div className="pdf-footer print-only">
            An independent tool by Ryan Lacerda. Not affiliated with Ironforge. Visit ironforge at https://www.ironforge.sanctum.so.
          </div>
        </div>
      )}

      <div className="footer-note">
        Built around Ironforge's publicly documented Solana-only platform: Sequential and Parallel RPC Routing, Firewall Rules, Incident Management Alerts, In-depth Observability, Transactions Monitoring, RPC Colocation. Plan tiers free $0 (100k req, 2 endpoints, 1 seat), hobby $49 (1M req, 3 endpoints, 2 seats), scale $249 (250M req, unlimited endpoints, 10 seats), business $999 (750M req, unlimited endpoints, 20 seats, 99.95% SLA). Overage is flat $3 per million requests on paid plans. No data leaves your browser.
      </div>

      <footer className="attribution">{BRAND.attribution}</footer>

      <div className={"toast " + (toast ? "show" : "")}>Brief copied to clipboard</div>
    </div>
  );
}

export default App;
