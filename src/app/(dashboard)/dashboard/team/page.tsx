"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { normalizeSearch } from "@/lib/stringUtils";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export default function TeamPage() {
  const { t } = useLanguage();
  const { data: session } = useSession();
  const [members, setMembers] = useState<any[]>([]);
  const [orgs, setOrgs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [newRole, setNewRole] = useState("Employee");
  const [newOrgId, setNewOrgId] = useState("");
  
  const [processing, setProcessing] = useState(false);
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  
  // Edit State
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("Employee");
  const [editOrgId, setEditOrgId] = useState("");
  const [leadershipDrafts, setLeadershipDrafts] = useState<Record<string, any>>({});

  const handleSaveEdit = async (memberId: string) => {
    try {
      const res = await fetch(`/api/team/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName, role: editRole, orgUnitId: editOrgId })
      });
      if (res.ok) {
        setEditingMemberId(null);
        fetchTeam();
      } else {
        const data = await res.json().catch(() => null);
        alert(data?.error || t.team.updateFailed);
      }
    } catch(e) { console.error(e); }
  };

  const fetchTeam = () => {
    fetch("/api/team")
      .then(res => {
         if(!res.ok) throw new Error(t.team.forbidden);
         return res.json();
      })
      .then(data => {
        setMembers(data.members || []);
        setOrgs(data.orgs || []);
        if (data.orgs && data.orgs.length > 0) {
           setNewOrgId(data.orgs[0].id);
        }
        setLoading(false);
      })
      .catch(err => {
         setError(err.message);
         setLoading(false);
      });
  };

  useEffect(() => {
    fetchTeam();
  }, []);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName, email: newEmail, role: newRole, orgUnitId: newOrgId })
      });
      if (!res.ok) {
         const d = await res.json();
         throw new Error(d.error || "Failed");
      }
      setNewName("");
      setNewEmail("");
      fetchTeam();
    } catch(err: any) {
      alert("Error: " + err.message);
    } finally {
      setProcessing(false);
    }
  };

  const handleRemove = async (id: string) => {
    if(!confirm(t.team.removeConfirm)) return;
    try {
      await fetch(`/api/team?id=${id}`, { method: "DELETE" });
      fetchTeam();
    } catch(e) {}
  };

  const getLeadershipDraft = (orgId: string) => leadershipDrafts[orgId] || {
    userId: "",
    title: "",
    scope: "deputy",
    isPrimary: false,
    canApprove: true,
  };

  const setLeadershipDraft = (orgId: string, patch: any) => {
    setLeadershipDrafts(prev => ({ ...prev, [orgId]: { ...getLeadershipDraft(orgId), ...patch } }));
  };

  const handleAddLeader = async (orgId: string) => {
    const draft = getLeadershipDraft(orgId);
    if (!draft.userId) return alert(t.team.alerts.selectLeaderFirst);
    const res = await fetch(`/api/orgs/${orgId}/leaders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    if (!res.ok) {
      const d = await res.json();
      return alert(d.error || "Failed to save leadership");
    }
    setLeadershipDrafts(prev => ({ ...prev, [orgId]: { userId: "", title: "", scope: "deputy", isPrimary: false, canApprove: true } }));
    fetchTeam();
  };

  const handleRemoveLeader = async (orgId: string, leaderId: string) => {
    if (!confirm(t.team.alerts.removeLeaderConfirm)) return;
    const res = await fetch(`/api/orgs/${orgId}/leaders?leaderId=${leaderId}`, { method: "DELETE" });
    if (!res.ok) {
      const d = await res.json();
      return alert(d.error || "Failed to remove leadership");
    }
    fetchTeam();
  };

  if (loading) return <div style={{ padding: "2rem", color: "white" }}>{t.team.loadingManifest}</div>;
  if (error) return <div style={{ padding: "2rem", color: "#ef4444" }}>{error}</div>;


  const filteredMembers = members.filter(m => {
    if (!searchQuery.trim()) return true;
    const queryParts = normalizeSearch(searchQuery).split(' ').filter(Boolean);
    const searchableString = normalizeSearch(`${m.name || ""} ${m.email} ${m.orgUnit?.name || ""} ${m.orgUnit?.parent?.name || ""}`);
    
    return queryParts.every(part => searchableString.includes(part));
  });

  const sortedOrgsForSelect = [...orgs].sort((a, b) => {
    if ((a.level || 0) !== (b.level || 0)) return (a.level || 0) - (b.level || 0);
    return (a.name || "").localeCompare(b.name || "");
  });

  const selectableOrgs = newRole === "Admin" || newRole === "Student"
    ? sortedOrgsForSelect
    : newRole === "Employee"
      ? sortedOrgsForSelect.filter(o => o.level === 2 || o.level === 3)
      : sortedOrgsForSelect;
  const leaderUsers = members.filter(m => m.role === "Leader").sort((a, b) => (a.name || "").localeCompare(b.name || ""));

  return (
    <div className="teamPageContainer" style={{ padding: "2rem", color: "white", maxWidth: "1200px", margin: "0 auto", boxSizing: "border-box", width: "100%" }}>
      <h1 style={{ fontSize: "1.75rem", marginBottom: "0.5rem" }}>{t.team.title}</h1>
      <p style={{ color: "#9ca3af", marginBottom: "2rem" }}>
        {t.team.subtitle}
      </p>

      {session?.user.role === "Admin" && (
        <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", marginBottom: "2rem" }}>
          <h3 style={{ marginBottom: "1rem" }}>{t.team.initMember}</h3>
          <form onSubmit={handleAddMember} style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
             <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: '200px' }}>
                <label style={{ fontSize: '0.85rem', marginBottom: '0.2rem', color: '#9ca3af' }}>{t.team.fullName}</label>
                <input required value={newName} onChange={e=>setNewName(e.target.value)} style={{ padding: '0.5rem', background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '4px' }}/>
             </div>
             <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: '200px' }}>
                <label style={{ fontSize: '0.85rem', marginBottom: '0.2rem', color: '#9ca3af' }}>{t.team.email}</label>
                <input required type="email" value={newEmail} onChange={e=>setNewEmail(e.target.value)} style={{ padding: '0.5rem', background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '4px' }}/>
             </div>
             <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: '120px' }}>
                <label style={{ fontSize: '0.85rem', marginBottom: '0.2rem', color: '#9ca3af' }}>{t.team.privilegeLevel}</label>
                <select value={newRole} onChange={e=>{ setNewRole(e.target.value); if (["Admin", "Student"].includes(e.target.value)) setNewOrgId(""); }} style={{ padding: '0.5rem', background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '4px' }}>
                   <option>Employee</option>
                   <option>Leader</option>
                   <option>Student</option>
                   <option>Admin</option>
                </select>
             </div>
             <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: '200px' }}>
                <label style={{ fontSize: '0.85rem', marginBottom: '0.2rem', color: '#9ca3af' }}>{t.team.assignUnit}</label>
                <select required={!["Admin", "Student"].includes(newRole)} value={newOrgId} onChange={e=>setNewOrgId(e.target.value)} style={{ padding: '0.5rem', background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '4px', minHeight: '40px' }}>
                   <option value="">{["Admin", "Student"].includes(newRole) ? "System / no unit" : newRole === "Leader" ? "Select managed unit..." : "Select L3 team/unit..."}</option>
                   {selectableOrgs.map(o => (
                      <option key={o.id} value={o.id}>
                        {`L${o.level} - ${o.parent?.name ? `${o.parent.name} / ` : ""}${o.name}`}
                      </option>
                   ))}
                </select>
                <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.25rem' }}>
                  {newRole === "Admin" ? "Admin can be system-level." : newRole === "Student" ? "Student can be created without a unit." : newRole === "Leader" ? "Leaders can be assigned to L1, L2, or L3 units." : "Employees can be assigned to a Level 2 unit (e.g. Phong/Ban) or a Level 3 unit (e.g. Bo mon/To)."}
                </span>
             </div>
             <button disabled={processing} style={{ padding: '0.5rem 1.5rem', background: '#f97316', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', height: '38px', fontWeight: 'bold' }}>
               {processing ? "..." : t.team.inviteBtn}
             </button>
          </form>
           <p style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.5rem' }}>{t.team.passwordNotice}</p>
        </div>
      )}

      {session?.user.role === "Admin" && orgs.length > 0 && (
        <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "8px", marginBottom: "2rem" }}>
          <h3 style={{ marginBottom: "1rem", color: '#fbbf24' }}>{t.team.orgAdminTitle}</h3>
          <p style={{ fontSize: '0.85rem', color: '#9ca3af', marginBottom: '1rem' }}>{t.team.orgAdminDesc}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', overflowX: 'auto' }}>
             {(() => {
                 const buildTreeArray = (allOrgs: any[], parentId: string | null = null): any[] => {
                     const children = allOrgs.filter(o => (o.parentId || null) === parentId);
                     let result: any[] = [];
                     for (const child of children) {
                         result.push(child);
                         result = result.concat(buildTreeArray(allOrgs, child.id));
                     }
                     return result;
                 };
                 const sortedOrgs = buildTreeArray(orgs);
                 
                 return sortedOrgs.map(org => (
                 <form key={`org-${org.id}`} onSubmit={async (e) => {
                    e.preventDefault();
                    // Basic internal fetch
                    const form = e.target as HTMLFormElement;
                    const newName = (form.elements.namedItem('orgName') as HTMLInputElement).value;
                    const btn = form.elements.namedItem('saveBtn') as HTMLButtonElement;
                    btn.disabled = true;
                    btn.innerText = "...";
                    try {
                       const res = await fetch("/api/orgs", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ id: org.id, newName })
                       });
                       if (!res.ok) {
                          const d = await res.json();
                          throw new Error(d.error || t.team.failedSwap);
                       }
                       await fetchTeam(); // Refresh the overarching local state
                    } catch (err: any) {
                       alert("Error: " + err.message);
                    } finally {
                       btn.disabled = false;
                       btn.innerText = t.team.saveBtn;
                    }
                 }} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(255,255,255,0.02)', padding: '0.5rem', borderRadius: '4px', marginLeft: `${Math.min(org.level - 1, 2) * 0.75}rem`, flexWrap: 'wrap' }}>
                     <div style={{ minWidth: 0, flex: '1 1 160px', fontSize: '0.8rem', color: '#94a3b8', textAlign: 'left' }}>
                        {t.team.levelPrefix} {org.level} 
                        {org.parentId ? ` (${orgs.find((o: any) => o.id === org.parentId)?.name})` : ''}
                     </div>
                     <input 
                         name="orgName" 
                         defaultValue={org.name} 
                         required 
                         style={{ flex: '1 1 160px', minWidth: 0, padding: '0.5rem', background: '#0f172a', border: '1px solid #334155', color: 'white', borderRadius: '4px' }} 
                     />
                     <button name="saveBtn" type="submit" style={{ padding: '0.5rem 1rem', background: '#f97316', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 'bold' }}>
                         {t.team.saveBtn}
                     </button>
                     {org.level < 3 && (
                         <button type="button" onClick={async () => {
                             const childName = window.prompt(`${t.team.spawnPrompt1} ${org.level + 1} ${t.team.spawnPrompt2} ${org.name}:`);
                             if (!childName) return;
                             try {
                                 const res = await fetch('/api/orgs', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ name: childName, level: org.level + 1, parentId: org.id })
                                 });
                                 if (!res.ok) throw new Error((await res.json()).error);
                                 fetchTeam();
                             } catch(err: any) { alert(err.message); }
                         }} style={{ padding: '0.5rem 1rem', background: '#10b981', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 'bold' }}>
                             {t.team.subunitBtn}
                         </button>
                     )}
                     {org.level > 1 && (
                         <button type="button" onClick={async () => {
                             const confirm1 = window.confirm(`${t.team.warnTerminate1} ${org.name} Level ${org.level} ${t.team.warnTerminate2}`);
                             if (!confirm1) return;
                             const confirm2 = window.prompt(`${t.team.criticalConfirm1} "${org.name}" ${t.team.criticalConfirm2}`);
                             if (confirm2 !== org.name) {
                                alert(t.team.abortDestruct); return;
                             }
                             try {
                                 const res = await fetch(`/api/orgs?id=${org.id}`, { method: 'DELETE' });
                                 if (!res.ok) throw new Error((await res.json()).error);
                                 fetchTeam();
                             } catch(err: any) { alert(err.message); }
                         }} style={{ padding: '0.5rem 1rem', background: '#ef4444', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 'bold' }}>
                             {t.team.destroyBtn}
                         </button>
                     )}
                      <div style={{ width: '100%', borderTop: '1px solid #1e293b', marginTop: '0.5rem', paddingTop: '0.5rem' }}>
                         <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                           <strong style={{ color: '#cbd5e1', fontSize: '0.85rem' }}>{t.team.leadership}</strong>
                           <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', width: '100%' }}>
                             <select value={getLeadershipDraft(org.id).userId} onChange={(e) => setLeadershipDraft(org.id, { userId: e.target.value })} style={{ padding: '0.4rem', background: '#0f172a', color: 'white', border: '1px solid #334155', borderRadius: '4px', flex: '1 1 150px', minWidth: 0 }}>
                               <option value="">{t.team.selectLeader}</option>
                               {leaderUsers.map(user => <option key={user.id} value={user.id}>{user.name || user.email}</option>)}
                             </select>
                             <input placeholder="Title" value={getLeadershipDraft(org.id).title} onChange={(e) => setLeadershipDraft(org.id, { title: e.target.value })} style={{ padding: '0.4rem', background: '#0f172a', color: 'white', border: '1px solid #334155', borderRadius: '4px', flex: '1 1 110px', minWidth: 0 }} />
                             <select value={getLeadershipDraft(org.id).scope} onChange={(e) => setLeadershipDraft(org.id, { scope: e.target.value })} style={{ padding: '0.4rem', background: '#0f172a', color: 'white', border: '1px solid #334155', borderRadius: '4px' }}>
                               <option value="primary">primary</option>
                               <option value="deputy">deputy</option>
                               <option value="acting">acting</option>
                               <option value="coordinator">coordinator</option>
                             </select>
                             <label style={{ display: 'flex', gap: '0.25rem', alignItems: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>
                               <input type="checkbox" checked={getLeadershipDraft(org.id).isPrimary} onChange={(e) => setLeadershipDraft(org.id, { isPrimary: e.target.checked })} />
                               {t.team.primary}
                             </label>
                             <label style={{ display: 'flex', gap: '0.25rem', alignItems: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>
                               <input type="checkbox" checked={getLeadershipDraft(org.id).canApprove} onChange={(e) => setLeadershipDraft(org.id, { canApprove: e.target.checked })} />
                               {t.team.approve}
                             </label>
                             <button type="button" onClick={() => handleAddLeader(org.id)} style={{ padding: '0.4rem 0.75rem', background: '#2563eb', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 'bold' }}>{t.team.add}</button>
                           </div>
                         </div>
                         <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                           {(org.leaders || []).length === 0 ? (
                             <span style={{ color: '#64748b', fontSize: '0.8rem' }}>{t.team.noLeadership}</span>
                           ) : org.leaders.map((leader: any) => (
                             <span key={leader.id} style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center', background: 'rgba(37,99,235,0.16)', border: '1px solid rgba(96,165,250,0.35)', color: '#bfdbfe', padding: '0.25rem 0.45rem', borderRadius: '4px', fontSize: '0.8rem' }}>
                               {leader.user?.name || leader.user?.email}
                               {leader.title ? ` - ${leader.title}` : ''}
                               {leader.isPrimary ? ` [${t.team.primary.toLowerCase()}]` : ''}
                               {!leader.canApprove ? (t.team.primary === "Primary" ? ' [view only]' : ' [chỉ xem]') : ''}
                               <button type="button" onClick={() => handleRemoveLeader(org.id, leader.id)} style={{ background: 'transparent', border: 'none', color: '#fca5a5', cursor: 'pointer', fontWeight: 'bold' }}>x</button>
                             </span>
                           ))}
                         </div>
                      </div>
                 </form>
             ));
             })()}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <input 
          type="search" 
          placeholder={t.team.searchPlaceholder} 
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ flex: '1 1 220px', maxWidth: "400px", padding: "0.6rem 1rem", background: "rgba(0,0,0,0.4)", border: "1px solid #f97316", color: "white", borderRadius: "20px", outline: "none", fontSize: "0.95rem" }}
        />
        <span style={{ fontSize: '0.85rem', color: '#9ca3af' }}>{t.team.showingMembers.replace('{count}', filteredMembers.length.toString())}</span>
      </div>

      <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: "8px", overflowX: "auto", width: "100%" }}>
         <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
               <tr style={{ background: "#0f172a", borderBottom: "1px solid #334155" }}>
                  <th style={{ padding: "1rem" }}>{t.team.colName}</th>
                  <th style={{ padding: "1rem" }}>{t.team.colEmail}</th>
                  <th style={{ padding: "1rem" }}>{t.team.colUnit}</th>
                  <th style={{ padding: "1rem" }}>{t.team.colRole}</th>
                  <th style={{ padding: "1rem" }}>{t.team.colAgility}</th>
                  <th style={{ padding: "1rem", textAlign: "right" }}>{t.team.colActions}</th>
               </tr>
            </thead>
            <tbody>
               {filteredMembers.map(m => (
                  <React.Fragment key={m.id}>
                    <tr onClick={() => setExpandedMemberId(expandedMemberId === m.id ? null : m.id)} style={{ borderBottom: expandedMemberId === m.id ? "none" : "1px solid #1e293b", cursor: "pointer", background: expandedMemberId === m.id ? "rgba(255,255,255,0.02)" : "transparent" }}>
                       <td data-label={t.team.colName} style={{ padding: "1rem", fontWeight: "bold", flexDirection: "column", alignItems: "flex-end" }}>
                          {editingMemberId === m.id ? (
                            <input
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              style={{ width: "100%", padding: "0.35rem", background: "#0f172a", color: "white", border: "1px solid #475569", borderRadius: "4px", fontWeight: "bold" }}
                            />
                          ) : (
                            <div>
                              {m.name || t.team.unknown}
                              <span style={{ marginLeft: '10px', fontSize: '0.7rem', color: '#64748b' }}>{expandedMemberId === m.id ? '▼' : '▶'}</span>
                            </div>
                          )}
                          {editingMemberId !== m.id && m.leaderships && m.leaderships.length > 0 && (
                            <div style={{ marginTop: '0.35rem', display: 'flex', gap: '0.3rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              {m.leaderships.map((leadership: any) => (
                                <span key={leadership.id} style={{ background: 'rgba(37,99,235,0.16)', border: '1px solid rgba(96,165,250,0.35)', color: '#bfdbfe', padding: '0.12rem 0.35rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 500 }}>
                                  Leader of: L{leadership.orgUnit?.level} {leadership.orgUnit?.name}{leadership.isPrimary ? ' - primary' : ''}
                                </span>
                              ))}
                            </div>
                          )}
                       </td>
                       <td data-label={t.team.colEmail} style={{ padding: "1rem", color: "#94a3b8", wordBreak: "break-all" }}>{m.email}</td>
                       <td data-label={t.team.colUnit} style={{ padding: "1rem" }}>
                          {editingMemberId === m.id ? (
                              <select 
                                value={editOrgId} 
                                onChange={(e) => setEditOrgId(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                style={{ width: "100%", padding: "0.2rem", background: "#0f172a", color: "white", border: "1px solid #475569" }}
                              >
                                  <option value="">{t.team.noneUnassigned}</option>
                                  {orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                              </select>
                          ) : (
                              <span style={{ whiteSpace: "pre-line", background: "rgba(168, 85, 247, 0.2)", color: "#d8b4fe", padding: "0.2rem 0.5rem", borderRadius: "4px", fontSize: "0.85rem", display: "inline-block" }}>
                                 {m.orgUnit?.name ? `${m.orgUnit.name}${m.orgUnit.parent?.name ? `\n${m.orgUnit.parent.name}` : ''}` : t.team.none}
                              </span>
                          )}
                       </td>
                       <td data-label={t.team.colRole} style={{ padding: "1rem" }}>
                          {editingMemberId === m.id ? (
                             <select 
                               value={editRole} 
                               onChange={(e) => setEditRole(e.target.value)}
                               onClick={(e) => e.stopPropagation()}
                               style={{ width: "100%", padding: "0.2rem", background: "#0f172a", color: "white", border: "1px solid #475569" }}
                             >
                                <option value="Employee">Employee</option>
                                <option value="Leader">Leader</option>
                                <option value="Student">Student</option>
                                <option value="Admin">Admin</option>
                             </select>
                          ) : (m.role)}
                       </td>
                       <td data-label={t.team.colAgility} style={{ padding: "1rem", color: "#fbbf24", fontWeight: "bold" }}>{m.velocityPoints}</td>
                       <td data-label={t.team.colActions} style={{ padding: "1rem", textAlign: "right" }}>
                          {session?.user.role !== "Admin" ? null : editingMemberId === m.id ? (
                             <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                               <button onClick={(e) => { e.stopPropagation(); handleSaveEdit(m.id); }} style={{ background: "#22c55e", color: "white", border: "none", padding: "0.25rem 0.75rem", borderRadius: "4px", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold" }}>
                                  {t.team.saveBtn}
                               </button>
                               <button onClick={(e) => { e.stopPropagation(); setEditingMemberId(null); }} style={{ background: "#475569", color: "white", border: "none", padding: "0.25rem 0.75rem", borderRadius: "4px", cursor: "pointer", fontSize: "0.85rem" }}>
                                  {t.team.cancelBtn}
                               </button>
                             </div>
                          ) : (
                             <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                               <button onClick={(e) => { e.stopPropagation(); setEditName(m.name || ""); setEditRole(m.role); setEditOrgId(m.orgUnit?.id || ""); setEditingMemberId(m.id); }} style={{ background: "#f97316", color: "white", border: "none", padding: "0.25rem 0.75rem", borderRadius: "4px", cursor: "pointer", fontSize: "0.85rem" }}>
                                  {t.team.editBtn}
                               </button>
                               <button onClick={(e) => { e.stopPropagation(); handleRemove(m.id); }} style={{ background: "transparent", color: "#ef4444", border: "1px solid rgba(239, 68, 68, 0.5)", padding: "0.25rem 0.75rem", borderRadius: "4px", cursor: "pointer", fontSize: "0.85rem" }}>
                                  {t.team.revokeBtn}
                               </button>
                             </div>
                          )}
                       </td>
                    </tr>
                    {expandedMemberId === m.id && (
                      <tr style={{ background: "rgba(0,0,0,0.2)", borderBottom: "1px solid #1e293b" }}>
                         <td colSpan={6} style={{ padding: "1.5rem" }}>
                            <h4 style={{ color: '#94a3b8', marginBottom: '1rem', borderBottom: '1px solid #334155', paddingBottom: '0.5rem' }}>{t.team.activeCapacity}</h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                               
                               {m.tasksAssigned && m.tasksAssigned.length > 0 && <h4 style={{marginTop: '0.5rem', color: '#94a3b8', fontSize: '0.85rem'}}>{t.team.kanbanWorkload}</h4>}
                               {m.tasksAssigned && m.tasksAssigned.map((t2: any) => {
                                    let rate = t.team.noDeadline;
                                    let statusColor = '#22c55e'; // default green

                                    if (t2.status === "Review") {
                                       rate = `0.0 ${t.team.hrsDay}`;
                                       statusColor = '#f97316'; // Blue indicating safe/in-QA
                                    } else if (t2.status === "Pending") {
                                       rate = `0.0 ${t.team.hrsDay}`;
                                       statusColor = '#64748b'; // Gray indicating not started
                                    } else if (t2.dueDate && t2.createdAt && t2.status === "In Progress") {
                                       // Calculate total lifespan days instead of remaining days, so past work on Review tasks still mathematically flattens the curve
                                       const totalMsSpan = new Date(t2.dueDate).getTime() - new Date(t2.createdAt).getTime();
                                       const totalLifecycleDays = Math.max(1, Math.ceil(totalMsSpan / (1000 * 60 * 60 * 24)));
                                       
                                       const headCount = t2._count?.assignees || 1;
                                       const est = t2.estimatedHours || 0;
                                       const sharedEst = est / headCount;

                                       rate = est === 0 ? `0.0 ${t.team.hrsDay}` : `${(sharedEst / totalLifecycleDays).toFixed(1)} ${t.team.hrsDay}`;

                                       // Panic metric for display
                                       const msLeft = new Date(t2.dueDate).getTime() - Date.now();
                                       const daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
                                       
                                       if (daysRemaining <= 2) {
                                          statusColor = '#ef4444'; // Red indicating panic timeframe
                                       }
                                    }
                                    
                                    const headCountLabel = t2._count?.assignees > 1 ? t.team.sharedAcross.replace('{count}', t2._count.assignees) : ``;

                                    return (
                                       <div key={t2.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'space-between', background: '#0f172a', padding: '0.75rem', borderRadius: '4px', borderLeft: `3px solid ${t2.status === "Review" ? '#f97316' : '#64748b'}` }}>
                                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                                            <strong>{t2.title}</strong>
                                            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>{t.team.statusLabel} {t2.status} | {t.team.totalEst} {t2.estimatedHours || 0} {t.team.hrsLabel} {headCountLabel}</span>
                                          </div>
                                          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column' }}>
                                            <span style={{ fontWeight: 'bold', color: statusColor }}>{rate} <span style={{ fontSize: '0.7rem', fontWeight: 'normal', color: '#64748b' }}>{t2.status === "Review" ? t.team.pendingQA : t2.status === "Pending" ? t.team.notStarted : t.team.lifespanRate}</span></span>
                                            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>{t.team.dueLabel} {t2.dueDate ? new Date(t2.dueDate).toLocaleDateString() : t.team.naLabel}</span>
                                          </div>
                                       </div>
                                    )
                                 })}
                               </div>
                            {/* RENDER FUTURE EVENTS AS CAPACITY RESERVATION */}
                            {m.eventsAssigned && m.eventsAssigned.length > 0 && <h4 style={{marginTop: '1rem', color: '#94a3b8', fontSize: '0.85rem'}}>{t.team.reservedBlocks}</h4>}
                            {m.eventsAssigned && m.eventsAssigned.map((e: any) => {
                                const durMs = new Date(e.endTime).getTime() - new Date(e.startTime).getTime();
                                const durHrs = (durMs / (1000 * 60 * 60)).toFixed(1);
                                const startStr = new Date(e.startTime).toLocaleString([], {month:'numeric', day:'numeric', hour: '2-digit', minute:'2-digit'});
                                const isPrivate = e.title.includes("Private") || e.isPrivate;
                                
                                return (
                                    <div key={`evt-${e.id}`} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'space-between', background: 'rgba(249, 115, 22, 0.1)', padding: '0.75rem', borderRadius: '4px', borderLeft: `3px solid ${isPrivate ? '#94a3b8' : '#f97316'}`, marginTop: '0.5rem' }}>
                                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        <strong>{isPrivate ? "🔒" : "🎥"} {e.title}</strong>
                                        <span style={{ fontSize: '0.8rem', color: '#64748b' }}>{t.team.startsLabel} {startStr}</span>
                                      </div>
                                      <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                                        <span style={{ fontWeight: 'bold', color: '#e2e8f0' }}>{durHrs} {t.team.hrsLabel} <span style={{ fontSize: '0.7rem', fontWeight: 'normal', color: '#64748b' }}>{t.team.absoluteRes}</span></span>
                                      </div>
                                    </div>
                                )
                            })}

                            {(!m.tasksAssigned || m.tasksAssigned.length === 0) && (!m.eventsAssigned || m.eventsAssigned.length === 0) && (
                                <div style={{ color: '#64748b', fontStyle: 'italic', marginTop: '0.5rem' }}>{t.team.noActiveRes}</div>
                            )}
                         </td>
                      </tr>
                    )}
                  </React.Fragment>
               ))}
               {filteredMembers.length === 0 && (
                 <tr>
                    <td colSpan={6} style={{ padding: "2rem", textAlign: "center", color: "#64748b" }}>
                       {searchQuery ? t.team.noMatch : t.team.emptyInfra}
                    </td>
                 </tr>
               )}
            </tbody>
         </table>
      </div>
    </div>
  );
}
