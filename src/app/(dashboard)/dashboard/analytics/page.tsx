"use client";

import { useEffect, useState } from "react";
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, AreaChart, Area } from "recharts";
import { useLanguage } from "@/lib/i18n/LanguageContext";

const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#f97316', '#3b82f6'];
const STATUS_COLORS = { "Pending": "#64748b", "In Progress": "#eab308", "Review": "#f97316", "Done": "#10b981" };

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isMobile;
}

function DxMatrixTable({ data, title, colorHex }: { data: any[], title: string, colorHex: string }) {
  const { t } = useLanguage();
  if (!data || data.length === 0) return null;
  return (
    <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1", border: `1px solid ${colorHex}` }}>
      <h3 className="dynamic-h3" style={{ color: colorHex }}>{title}</h3>
      <div style={{ overflowX: "auto", marginTop: "1rem", scrollbarWidth: "thin", scrollbarColor: `${colorHex} rgba(0,0,0,0.2)` }}>
        <table className="dx-table" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", whiteSpace: "nowrap" }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${colorHex}55`, color: "#94a3b8" }}>
              <th style={{ padding: "0.75rem", minWidth: "100px" }}>{t.analytics.table.unitDivision}</th>
              <th style={{ padding: "0.75rem", textAlign: "center" }}>{t.analytics.table.headcount}</th>
              <th style={{ padding: "0.75rem", textAlign: "center" }}>{t.analytics.table.tasksAuthored}</th>
              <th style={{ padding: "0.75rem", textAlign: "center" }}>{t.analytics.table.tasksHandled}</th>
              <th style={{ padding: "0.75rem", textAlign: "center" }}>{t.analytics.table.mtgsDriven}</th>
              <th style={{ padding: "0.75rem", textAlign: "center" }}>{t.analytics.table.mtgsJoined}</th>
              <th style={{ padding: "0.75rem", textAlign: "center" }}>{t.analytics.table.interactions}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => {
               const hc = row.headcount || 1;
               return (
                 <tr key={i} style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                   <td style={{ padding: "0.75rem", fontWeight: "bold", color: "white" }}>{row.name}</td>
                   <td style={{ padding: "0.75rem", textAlign: "center", color: "#94a3b8" }}>{row.headcount}</td>
                   <td style={{ padding: "0.75rem", textAlign: "center" }}>
                      <div className="raw-value" style={{ color: "white", fontWeight: "bold" }}>{row.tasksCreated}</div>
                      <div className="avg-badge" style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: colorHex, marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(row.tasksCreated / hc).toFixed(1)}</div>
                   </td>
                   <td style={{ padding: "0.75rem", textAlign: "center" }}>
                      <div className="raw-value" style={{ color: "white", fontWeight: "bold" }}>{row.tasksAssigned}</div>
                      <div className="avg-badge" style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: colorHex, marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(row.tasksAssigned / hc).toFixed(1)}</div>
                   </td>
                   <td style={{ padding: "0.75rem", textAlign: "center" }}>
                      <div className="raw-value" style={{ color: "white", fontWeight: "bold" }}>{row.meetingsOrganized}</div>
                      <div className="avg-badge" style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: colorHex, marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(row.meetingsOrganized / hc).toFixed(1)}</div>
                   </td>
                   <td style={{ padding: "0.75rem", textAlign: "center" }}>
                      <div className="raw-value" style={{ color: "white", fontWeight: "bold" }}>{row.meetingsAttended}</div>
                      <div className="avg-badge" style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: colorHex, marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(row.meetingsAttended / hc).toFixed(1)}</div>
                   </td>
                   <td style={{ padding: "0.75rem", textAlign: "center" }}>
                      <div className="raw-value" style={{ color: "white", fontWeight: "bold" }}>{row.totalInteractions}</div>
                      <div className="avg-badge" style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: colorHex, marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(row.totalInteractions / hc).toFixed(1)}</div>
                   </td>
                 </tr>
               );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PersonalTab({ data }: { data: any }) {
  const { t } = useLanguage();
  if (!data) return null;

  const translatedByStatus = data.byStatus ? data.byStatus.map((entry: any) => ({
    ...entry,
    name: 
      entry.name === 'Pending' ? t.board.columns.pending :
      entry.name === 'In Progress' ? t.board.columns.inProgress :
      entry.name === 'Review' ? t.board.columns.review :
      entry.name === 'Done' ? t.board.columns.done :
      entry.name
  })) : [];

  const translatedSlaStats = data.slaStats ? data.slaStats.map((entry: any) => ({
    ...entry,
    name:
      entry.name === 'Late' ? t.analytics.charts.lateFlags :
      entry.name === 'On Time' ? t.analytics.charts.onTime :
      entry.name
  })) : [];

  return (
    <div className="main-layout-grid">
      
      {/* DIGITAL TRANSFORMATION PROFILE */}
      {data.dx && (
        <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1", border: "1px solid #3b82f6" }}>
          <h3 style={{ color: "#3b82f6" }}>{t.analytics.personal.dxProfile}</h3>
          <p style={{ color: "#94a3b8", fontSize: "0.85rem", marginBottom: "1rem" }}>{t.analytics.personal.dxProfileDesc}</p>
          <div className="responsive-grid">
             <div style={{ background: "rgba(59, 130, 246, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center" }}>
                <div style={{ fontSize: "0.8rem", color: "#93c5fd" }}>{t.analytics.table.tasksAuthored}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "white" }}>{data.dx.tasksCreated}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#60a5fa", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.tasksCreated / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
             <div style={{ background: "rgba(59, 130, 246, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center" }}>
                <div style={{ fontSize: "0.8rem", color: "#93c5fd" }}>{t.analytics.table.tasksHandled}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "white" }}>{data.dx.tasksAssigned}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#60a5fa", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.tasksAssigned / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
             <div style={{ background: "rgba(139, 92, 246, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center" }}>
                <div style={{ fontSize: "0.8rem", color: "#c4b5fd" }}>{t.analytics.table.mtgsDriven}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "white" }}>{data.dx.meetingsOrganized}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#a78bfa", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.meetingsOrganized / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
             <div style={{ background: "rgba(139, 92, 246, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center" }}>
                <div style={{ fontSize: "0.8rem", color: "#c4b5fd" }}>{t.analytics.table.mtgsJoined}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "white" }}>{data.dx.meetingsAttended}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#a78bfa", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.meetingsAttended / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
             <div style={{ background: "rgba(249, 115, 22, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center", border: "1px solid #f97316" }}>
                <div style={{ fontSize: "0.8rem", color: "#fdba74" }}>{t.analytics.personal.interactions14d}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "#f97316" }}>{data.dx.totalInteractions}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#f97316", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.totalInteractions / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
          </div>
        </div>
      )}

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1" }}>
        <h3>{t.analytics.personal.interactionPulse}</h3>
        <p style={{ color: "#94a3b8", fontSize: "0.85rem", marginBottom: "1rem" }}>{t.analytics.personal.interactionPulseDesc}</p>
        <div style={{ height: 250, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={250}>
            <AreaChart data={data.pulse} margin={{ left: 0 }}>
              <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} />
              <YAxis stroke="#94a3b8" />
              <Tooltip contentStyle={{ background: '#1e293b', border: 'none', color: 'white' }} />
              <Area type="monotone" dataKey="actions" stroke="#f97316" fillOpacity={0.3} fill="#f97316" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px" }}>
        <h3>{t.analytics.personal.taskStatusAlloc}</h3>
        <div style={{ height: 250, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={250}>
            <PieChart>
              <Pie data={translatedByStatus} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                {translatedByStatus.map((entry: any, index: number) => (
                  <Cell key={`cell-${index}`} fill={STATUS_COLORS[data.byStatus[index].name as keyof typeof STATUS_COLORS] || COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip wrapperStyle={{ background: '#1e293b', border: 'none' }} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
      
      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <h3>{t.analytics.personal.meetingBurnDocs}</h3>
        </div>
        <div style={{ textAlign: 'center', margin: '2rem 0' }}>
            <div style={{ fontSize: "3rem", fontWeight: "bold", color: "#fca5a5" }}>{Number(data.meetingBurn).toFixed(1)}h</div>
            <p style={{ color: "#ef4444", fontSize: "0.9rem" }}>{t.analytics.personal.eventCalSync}</p>
        </div>
        <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: "2rem", fontWeight: "bold", color: "#60a5fa" }}>{data.wikiCount}</div>
            <p style={{ color: "#93c5fd", fontSize: "0.9rem" }}>{t.analytics.personal.kbDocsAuthored}</p>
        </div>
      </div>

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px" }}>
        <h3>{t.analytics.personal.slaEnforcement}</h3>
        <div style={{ height: 250, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={250}>
            <PieChart>
              <Pie data={translatedSlaStats} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                {translatedSlaStats.map((entry: any, index: number) => (
                  <Cell key={`cell-${index}`} fill={data.slaStats[index].name === 'Late' ? '#ef4444' : '#10b981'} />
                ))}
              </Pie>
              <Tooltip wrapperStyle={{ background: '#1e293b', border: 'none' }} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ background: "rgba(249,115,22,0.1)", border: "1px solid #f97316", padding: "1.5rem", borderRadius: "8px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
        <h3 style={{ color: "#f97316", marginBottom: "0.5rem" }}>{t.analytics.personal.velocityScore}</h3>
        <div style={{ fontSize: "5rem", fontWeight: "bold", color: "white" }}>{data.points}</div>
        <p style={{ color: "#fdba74" }}>{t.analytics.personal.agilityRank}</p>
      </div>
    </div>
  );
}

function Level3Tab({ data }: { data: any }) {
  const { t } = useLanguage();
  if (!data) return null;
  return (
    <div className="main-layout-grid">
      
      {/* UNIT DX SUMMARY */}
      <DxMatrixTable data={data.dx} title={t.analytics.level3.unitDxMatrix} colorHex="#10b981" />

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1" }}>
        <h3>{t.analytics.level3.timeEstAccr}</h3>
        <p style={{ color: "#94a3b8", fontSize: "0.85rem", marginBottom: "1rem" }}>{t.analytics.level3.timeEstAccrDesc}</p>
        <div style={{ height: 350, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={350}>
             <BarChart data={data.estAccr} margin={{ left: 20 }}>
              <XAxis dataKey="name" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.1)' }} contentStyle={{ background: '#1e293b', border: 'none', color: 'white' }} />
              <Legend />
              <Bar dataKey="est" name={t.analytics.charts.estTime} fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="log" name={t.analytics.charts.actualHours} fill="#ec4899" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px" }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>{t.analytics.level3.velocityLeaderboard}</h3>
        <div style={{ height: 250, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={250}>
             <BarChart data={data.leaderboard} layout="vertical" margin={{ left: 20 }}>
              <XAxis type="number" stroke="#94a3b8" />
              <YAxis dataKey="name" type="category" stroke="#94a3b8" width={80} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.1)' }} contentStyle={{ background: '#1e293b', border: 'none', color: 'white' }} />
              <Bar dataKey="value" name={t.analytics.charts.points} fill="#fbbf24" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px" }}>
        <h3>{t.analytics.level3.workloadHeatmap}</h3>
        <div style={{ height: 250, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={250}>
             <BarChart data={data.byAssignee} layout="vertical" margin={{ left: 8, right: 8 }}>
              <XAxis type="number" stroke="#94a3b8" />
              <YAxis dataKey="name" type="category" stroke="#94a3b8" width={88} tick={{ fontSize: 11 }} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.1)' }} contentStyle={{ background: '#1e293b', border: 'none', color: 'white' }} />
              <Bar dataKey="value" name={t.analytics.charts.assignedTasks} fill="#f97316" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function Level2Tab({ data }: { data: any }) {
  const { t } = useLanguage();
  const isMobile = useIsMobile();
  if (!data) return null;
  return (
    <div className="main-layout-grid">

      {/* DIVISION DX SUMMARY */}
      <DxMatrixTable data={data.dx} title={t.analytics.level2.divDxMatrix} colorHex="#8b5cf6" />

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1" }}>
        <h3>{t.analytics.level2.slaComparison}</h3>
        <p style={{ color: "#94a3b8", fontSize: "0.85rem", marginBottom: "1rem" }}>{t.analytics.level2.slaComparisonDesc}</p>
        <div style={{ height: 350, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={350}>
             <BarChart data={data.slaByTeam} layout="vertical" margin={{ left: isMobile ? 0 : 100, right: 8 }}>
              <XAxis type="number" stroke="#94a3b8" />
              <YAxis dataKey="name" type="category" stroke="#94a3b8" width={isMobile ? 92 : 180} tick={{ fontSize: isMobile ? 10 : 12 }} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.1)' }} contentStyle={{ background: '#1e293b', border: 'none', color: 'white' }} />
              <Legend />
              <Bar dataKey="onTime" name={t.analytics.charts.onTimeDelivery} stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
              <Bar dataKey="late" name={t.analytics.charts.lateDiscrepancies} stackId="a" fill="#ef4444" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px" }}>
        <h3>{t.analytics.level2.bandwidthDist}</h3>
        <div style={{ height: 250, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={250}>
            <PieChart>
              <Pie data={data.byTeam} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value" label>
                {data.byTeam.map((entry: any, index: number) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip wrapperStyle={{ background: '#1e293b', border: 'none' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
      
      <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid #10b981", padding: "1.5rem", borderRadius: "8px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
        <h3 style={{ color: "#10b981", marginBottom: "0.5rem" }}>{t.analytics.level2.l3Collab}</h3>
        <div style={{ fontSize: "4rem", fontWeight: "bold", color: "white" }}>{data.crossTeamTasks}</div>
        <p style={{ color: "#6ee7b7", textAlign: "center" }}>{t.analytics.level2.l3CollabDesc}</p>
      </div>
    </div>
  );
}

function Level1Tab({ data, fullData }: { data: any, fullData: any }) {
  const { t } = useLanguage();
  const isMobile = useIsMobile();
  const [filterLevel, setFilterLevel] = useState<"global" | "level2" | "level3">("global");
  if (!data) return null;
  return (
    <div className="main-layout-grid">
      <div style={{ gridColumn: "1 / -1", display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center", background: "rgba(0,0,0,0.3)", padding: "1rem", borderRadius: "8px" }}>
         <span style={{ color: "#fbbf24", fontWeight: "bold" }}>{t.analytics.level1.dxViewer}</span>
         <select value={filterLevel} onChange={(e: any) => setFilterLevel(e.target.value)} style={{ flex: "1 1 180px", minWidth: 0, maxWidth: "100%", padding: "0.5rem", borderRadius: "4px", background: "#1e293b", color: "white", border: "1px solid #334155" }}>
            <option value="global">{t.analytics.level1.globalExecSummary}</option>
            <option value="level2">{t.analytics.level1.viewAllDivs}</option>
            <option value="level3">{t.analytics.level1.viewAllUnits}</option>
         </select>
      </div>

      {filterLevel === "global" && data.dx && (
        <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1", border: "1px solid #fbbf24" }}>
          <h3 style={{ color: "#fbbf24" }}>{t.analytics.level1.execBoardDx}</h3>
          <p style={{ color: "#94a3b8", fontSize: "0.85rem", marginBottom: "1rem" }}>{t.analytics.level1.execBoardDxDesc}</p>
          <div className="responsive-grid">
             <div style={{ background: "rgba(251, 191, 36, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center" }}>
                <div style={{ fontSize: "0.8rem", color: "#fcd34d" }}>{t.analytics.level1.globalAuthored}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "white" }}>{data.dx.tasksCreated}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#fbbf24", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.tasksCreated / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
             <div style={{ background: "rgba(251, 191, 36, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center" }}>
                <div style={{ fontSize: "0.8rem", color: "#fcd34d" }}>{t.analytics.level1.globalHandled}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "white" }}>{data.dx.tasksAssigned}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#fbbf24", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.tasksAssigned / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
             <div style={{ background: "rgba(245, 158, 11, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center" }}>
                <div style={{ fontSize: "0.8rem", color: "#fca5a5" }}>{t.analytics.level1.globalMtgsDriven}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "white" }}>{data.dx.meetingsOrganized}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#f87171", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.meetingsOrganized / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
             <div style={{ background: "rgba(245, 158, 11, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center" }}>
                <div style={{ fontSize: "0.8rem", color: "#fca5a5" }}>{t.analytics.level1.globalMtgsJoined}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "white" }}>{data.dx.meetingsAttended}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#f87171", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.meetingsAttended / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
             <div style={{ background: "rgba(249, 115, 22, 0.1)", padding: "1rem", borderRadius: "4px", textAlign: "center", border: "1px solid #f97316" }}>
                <div style={{ fontSize: "0.8rem", color: "#fdba74" }}>{t.analytics.level1.globalInteractions}</div>
                <div style={{ fontSize: "2rem", fontWeight: "bold", color: "#f97316" }}>{data.dx.totalInteractions}</div>
                <div style={{ display: "inline-block", padding: "0.1rem 0.5rem", borderRadius: "12px", background: "rgba(255,255,255,0.1)", fontSize: "0.7rem", color: "#f97316", marginTop: "0.25rem" }}>{t.analytics.table.avg}: {(data.dx.totalInteractions / (data.dx.headcount || 1)).toFixed(1)}/p</div>
             </div>
          </div>
        </div>
      )}

      {filterLevel === "level2" && fullData.level2 && fullData.level2.dx && (
         <DxMatrixTable data={fullData.level2.dx} title={t.analytics.level1.divDxMatrixAll} colorHex="#8b5cf6" />
      )}

      {filterLevel === "level3" && fullData.level3 && fullData.level3.dx && (
         <DxMatrixTable data={fullData.level3.dx} title={t.analytics.level1.unitDxMatrixAll} colorHex="#10b981" />
      )}

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1", borderLeft: "4px solid #f97316" }}>
        <h3 style={{ color: "#f97316" }}>{t.analytics.level1.ghostAudit}</h3>
        <p style={{ color: "#94a3b8", fontSize: "0.85rem", marginBottom: "1rem" }}>
          {t.analytics.level1.ghostAuditDesc}
        </p>
        <div style={{ maxHeight: "250px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {data.ghostTelemetry.length === 0 ? (
             <div style={{ padding: "1rem", color: "#10b981", textAlign: "center", background: "rgba(16,185,129,0.1)", borderRadius: "4px" }}>
               {t.analytics.level1.cleanMatrix}
             </div>
          ) : (
             data.ghostTelemetry.map((g: any, i: number) => (
               <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", justifyContent: "space-between", background: "rgba(239,68,68,0.1)", padding: "1rem", borderRadius: "4px", border: "1px solid rgba(239,68,68,0.3)" }}>
                  <div>
                    <div style={{ fontWeight: "bold", color: "white" }}>{g.name}</div>
                    <div style={{ fontSize: "0.8rem", color: "#fca5a5" }}>{g.pendingTasksCount} {t.analytics.level1.pendingTasks}</div>
                  </div>
                  <div style={{ color: "#ef4444", fontSize: "0.8rem", display: "flex", alignItems: "center" }}>
                    {t.analytics.level1.zeroActions}
                  </div>
               </div>
             ))
          )}
        </div>
      </div>

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1" }}>
        <h3>{t.analytics.level1.slaFailureDiv}</h3>
        <p style={{ color: "#94a3b8", fontSize: "0.85rem", marginBottom: "1rem" }}>{t.analytics.level1.slaFailureDivDesc}</p>
        <div style={{ height: 350, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={350}>
             <BarChart data={data.slaByDivision} layout="vertical" margin={{ left: isMobile ? 0 : 100, right: 8 }}>
              <XAxis type="number" stroke="#94a3b8" />
              <YAxis dataKey="name" type="category" stroke="#94a3b8" width={isMobile ? 92 : 180} tick={{ fontSize: isMobile ? 10 : 12 }} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.1)' }} contentStyle={{ background: '#1e293b', border: 'none', color: 'white' }} />
              <Legend />
              <Bar dataKey="onTime" name={t.analytics.charts.onTime} stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
              <Bar dataKey="late" name={t.analytics.charts.lateFlags} stackId="a" fill="#ef4444" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px" }}>
        <h3>{t.analytics.level1.macroBandwidth}</h3>
        <div style={{ height: 250, marginTop: "1rem" }}>
          <ResponsiveContainer width="99%" height={250}>
            <PieChart>
              <Pie data={data.byDivision} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value" label>
                {data.byDivision.map((entry: any, index: number) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip wrapperStyle={{ background: '#1e293b', border: 'none' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
      
      <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid #10b981", padding: "1.5rem", borderRadius: "8px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
        <h3 style={{ color: "#10b981", marginBottom: "0.5rem" }}>{t.analytics.level1.orgCollab}</h3>
        <div style={{ fontSize: "4rem", fontWeight: "bold", color: "white" }}>{data.crossDivTasks}</div>
        <p style={{ color: "#6ee7b7", textAlign: "center" }}>{t.analytics.level1.orgCollabDesc}</p>
      </div>

      {data.ghostTelemetry && (
         <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", gridColumn: "1 / -1" }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#ef4444' }}>
              {t.analytics.level1.wholeGhostAudit}
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#94a3b8', marginBottom: '1rem' }}>
              {t.analytics.level1.wholeGhostAuditDesc}
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: "1rem" }}>
               {data.ghostTelemetry.length === 0 ? (
                 <div style={{ color: '#10b981', padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', borderRadius: '4px', border: '1px solid #10b981' }}>
                    {t.analytics.level1.wholeCleanMatrix}
                 </div>
               ) : (
                 data.ghostTelemetry.map((u: any, i: number) => (
                    <div key={i} style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '1rem', borderRadius: '4px' }}>
                       <div style={{ fontWeight: 'bold', color: 'white' }}>{u.name}</div>
                       <div style={{ fontSize: '0.8rem', color: '#fca5a5', marginTop: '0.25rem' }}>
                          {t.analytics.level1.deathLockTasks} <span style={{ fontWeight: 'bold' }}>{u.pendingTasksCount}</span>
                       </div>
                    </div>
                 ))
               )}
            </div>
         </div>
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("personal");

  useEffect(() => {
    fetch("/api/analytics")
      .then(res => res.json())
      .then(d => {
        setData(d);
        setLoading(false);
      });
  }, []);

  if (loading) return <div style={{ color: "white", padding: "2rem" }}>{t.analytics.main.extracting}</div>;
  if (!data) return null;

  return (
    <div className="analytics-container" style={{ padding: "2rem", color: "white", maxWidth: "1600px", margin: "0 auto", boxSizing: "border-box", overflowX: "hidden", width: "100%" }}>
      <style>{`
        .responsive-grid {
           display: grid;
           grid-template-columns: repeat(5, 1fr);
           gap: 1rem;
        }
        .main-layout-grid {
           display: grid;
           grid-template-columns: repeat(2, 1fr);
           gap: 2rem;
           width: 100%;
        }
        .main-layout-grid > * {
           min-width: 0;
           max-width: 100%;
           overflow: hidden;
        }
        
        @media (max-width: 1024px) {
           .responsive-grid {
              grid-template-columns: repeat(3, 1fr);
           }
           .main-layout-grid {
              grid-template-columns: 1fr;
              gap: 1rem;
           }
        }
        @media (max-width: 768px) {
           .analytics-container {
              padding: 0.5rem !important;
           }
           .analytics-container h1 {
              font-size: 1.1rem !important;
              margin-bottom: 0.75rem !important;
           }
           .analytics-container h3 {
              font-size: 0.9rem !important;
           }
           .analytics-container p {
              font-size: 0.75rem !important;
           }
           .responsive-grid {
              grid-template-columns: repeat(2, 1fr);
              gap: 0.5rem;
           }
           .responsive-grid > div:last-child {
              grid-column: 1 / -1;
           }
           .main-layout-grid {
              gap: 0.75rem;
           }
           
           /* Scale down ALL panel inner content */
           .main-layout-grid > div {
              padding: 0.75rem !important;
              border-radius: 6px !important;
           }
           
           /* Scale down DX summary box numbers */
           .responsive-grid > div {
              padding: 0.5rem !important;
           }
           .responsive-grid > div > div:nth-child(2) {
              font-size: 1.5rem !important;
           }
           
           /* Scale down the DX matrix table */
           .dx-table {
              font-size: 0.7rem !important;
           }
           .dx-table th {
              padding: 0.25rem 0.3rem !important;
              font-size: 0.65rem !important;
           }
           .dx-table td {
              padding: 0.25rem 0.3rem !important;
              font-size: 0.7rem !important;
           }
           .dx-table .raw-value {
              font-size: 0.8rem !important;
           }
           .dx-table .avg-badge {
              font-size: 0.55rem !important;
              padding: 0.05rem 0.25rem !important;
           }
           
           /* Scale down chart containers */
           .recharts-wrapper {
              font-size: 0.7rem !important;
           }
           
           /* Scale down big numbers like Velocity Score */
           .analytics-container div[style*="font-size: 5rem"],
           .analytics-container div[style*="fontSize"] {
              max-width: 100%;
           }
           
           /* Tab buttons */
           .analytics-container button {
              font-size: 0.75rem !important;
              padding: 0.4rem 0.6rem !important;
           }
           
           /* Select dropdowns */
           .analytics-container select {
              font-size: 0.75rem !important;
              padding: 0.3rem !important;
           }
        }
      `}</style>
      <h1 style={{ marginBottom: "1.5rem", fontSize: "1.75rem" }}>{t.analytics.main.title}</h1>
      
      <div style={{ display: "flex", gap: "1rem", marginBottom: "2rem", borderBottom: "1px solid #334155", paddingBottom: "0.5rem", overflowX: "auto" }}>
         <button 
            onClick={() => setActiveTab("personal")}
            style={{ padding: "0.5rem 1rem", background: activeTab === "personal" ? "rgba(249,115,22,0.2)" : "transparent", color: activeTab === "personal" ? "#f97316" : "#64748b", border: "none", borderRadius: "4px", fontSize: "1rem", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }}
         >
            {t.analytics.main.scope4}
         </button>
         
         {data.accessLevel <= 3 && (
           <button 
              onClick={() => setActiveTab("level3")}
              style={{ padding: "0.5rem 1rem", background: activeTab === "level3" ? "rgba(249,115,22,0.2)" : "transparent", color: activeTab === "level3" ? "#f97316" : "#64748b", border: "none", borderRadius: "4px", fontSize: "1rem", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }}
           >
              {t.analytics.main.scope3}
           </button>
         )}
         
         {data.accessLevel <= 2 && (
           <button 
              onClick={() => setActiveTab("level2")}
              style={{ padding: "0.5rem 1rem", background: activeTab === "level2" ? "rgba(249,115,22,0.2)" : "transparent", color: activeTab === "level2" ? "#f97316" : "#64748b", border: "none", borderRadius: "4px", fontSize: "1rem", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }}
           >
              {t.analytics.main.scope2}
           </button>
         )}

         {data.accessLevel === 1 && (
           <button 
              onClick={() => setActiveTab("level1")}
              style={{ padding: "0.5rem 1rem", background: activeTab === "level1" ? "rgba(249,115,22,0.2)" : "transparent", color: activeTab === "level1" ? "#f97316" : "#64748b", border: "none", borderRadius: "4px", fontSize: "1rem", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }}
           >
              {t.analytics.main.scope1}
           </button>
         )}
      </div>

      <div style={{ width: "100%", overflowX: "hidden" }}>
          {activeTab === "personal" && <PersonalTab data={data.personal} />}
          {activeTab === "level3" && <Level3Tab data={data.level3} />}
          {activeTab === "level2" && <Level2Tab data={data.level2} />}
          {activeTab === "level1" && <Level1Tab data={data.level1} fullData={data} />}
      </div>
    </div>
  );
}
