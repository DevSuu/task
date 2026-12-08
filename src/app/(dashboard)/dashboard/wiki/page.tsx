"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import styles from "./wiki.module.css";
import RichTextEditor from "@/components/RichTextEditor";
import { sanitizeHtml } from "@/lib/sanitizer";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export default function KnowledgeBase() {
  const { t } = useLanguage();
  const { data: session } = useSession();
  const [orgs, setOrgs] = useState<any[]>([]);
  const [docs, setDocs] = useState<any[]>([]);
  const [activeDoc, setActiveDoc] = useState<any | null>(null);
  
  const [isCreating, setIsCreating] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftOrg, setDraftOrg] = useState("");

  const fetchData = async () => {
    try {
      const res = await fetch("/api/wiki");
      if (res.ok) {
        const d = await res.json();
        setOrgs(d.orgs || []);
        setDocs(d.documents || []);
      }
    } catch(e) {}
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSave = async () => {
      if (!draftTitle || !draftContent || !draftOrg) return alert(t.wiki.missingFields);
      try {
          const res = await fetch("/api/wiki", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: draftTitle, content: draftContent, orgUnitId: draftOrg })
          });
          if (res.ok) {
              const d = await res.json();
              await fetchData();
              setIsCreating(false);
              setActiveDoc(d.doc);
          } else {
              alert((await res.json()).error);
          }
      } catch(e) {}
  };

  const handleDestruction = async (id: string, name: string) => {
      const confirm1 = window.confirm(`${t.wiki.deleteWarning} '${name}'.`);
      if (!confirm1) return;
      try {
          const res = await fetch(`/api/wiki?id=${id}`, { method: "DELETE" });
          if (res.ok) {
              setActiveDoc(null);
              fetchData();
          } else { alert((await res.json()).error); }
      } catch(e) {}
  };

  return (
    <div className={styles.container}>
      <aside className={styles.sidebar}>
         <button className={styles.createBtn} onClick={() => { setIsCreating(true); setActiveDoc(null); setDraftTitle(""); setDraftContent(""); }}>
            {t.wiki.createDoc}
         </button>
         <hr style={{ borderColor: '#1e293b', margin: '0' }}/>
         
         {orgs.map(org => {
             const orgDocs = docs.filter(d => d.orgUnitId === org.id);
             return (
                 <div key={org.id} className={styles.orgBlock}>
                    <div className={styles.orgHeader}>
                       {org.name} <span style={{opacity: 0.5}}>(L{org.level})</span>
                    </div>
                    {orgDocs.length === 0 ? <div style={{fontSize:'0.8rem',color:'#475569',fontStyle:'italic',padding:'0 0.5rem'}}>{t.wiki.emptyMatrix}</div> : null}
                    {orgDocs.map(d => (
                        <div 
                           key={d.id} 
                           className={`${styles.docItem} ${activeDoc?.id === d.id ? styles.active : ''}`}
                           onClick={() => { setIsCreating(false); setActiveDoc(d); }}
                        >
                           📄 {d.title}
                        </div>
                    ))}
                 </div>
             )
         })}
      </aside>
      
      <main className={styles.main}>
          {isCreating ? (
              <div className={styles.editorWrapper}>
                 <h2 style={{color: '#fbbf24', marginBottom: '1rem'}}>{t.wiki.draftTitle}</h2>
                 <input 
                    placeholder={t.wiki.docTitlePlaceholder} 
                    value={draftTitle} 
                    onChange={e => setDraftTitle(e.target.value)}
                    style={{ fontSize: '2rem', background: 'transparent', border: 'none', borderBottom: '2px solid #334155', color: 'white', outline: 'none', padding: '0.5rem 0' }}
                 />
                 <select 
                    value={draftOrg} 
                    onChange={e => setDraftOrg(e.target.value)}
                    style={{ padding: '0.75rem', background: '#0f172a', color: 'white', border: '1px solid #334155', borderRadius: '4px' }}
                 >
                    <option value="">{t.wiki.selectOrgSilo}</option>
                    {orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                 </select>
                 
                 <div style={{ background: '#1e293b', padding: '1rem', borderRadius: '8px' }}>
                    <RichTextEditor value={draftContent} onChange={setDraftContent} placeholder={t.wiki.injectPlaceholder} />
                 </div>
                 
                 <button onClick={handleSave} style={{ padding: '1rem', background: '#f97316', color: 'white', fontWeight: 'bold', fontSize: '1.2rem', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>
                    {t.wiki.finalizeBtn}
                 </button>
              </div>
          ) : activeDoc ? (
              <div className={styles.viewerWrapper}>
                 <h1 className={styles.docTitle}>{activeDoc.title}</h1>
                 <div className={styles.docMeta}>
                    <span>
                       {t.wiki.byLabel} <strong style={{color:'#fb923c'}}>{activeDoc.creator.name}</strong> {t.wiki.matrixLabel} <strong>{activeDoc.orgUnit.name}</strong> {t.wiki.updatedLabel} {new Date(activeDoc.updatedAt).toLocaleDateString()}
                    </span>
                    {(session?.user.id === activeDoc.creatorId || session?.user.role === "Admin") && (
                        <button onClick={() => handleDestruction(activeDoc.id, activeDoc.title)} style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', textDecoration: 'underline' }}>
                            {t.wiki.destroyFile}
                        </button>
                    )}
                 </div>
                 <div style={{color: '#cbd5e1', lineHeight: '1.7', fontSize: '1.05rem', overflowWrap: 'anywhere', wordBreak: 'break-word'}} dangerouslySetInnerHTML={{ __html: sanitizeHtml(activeDoc.content) }} />
              </div>
          ) : (
              <div style={{ display: 'flex', height: '100%', minHeight: '200px', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '2rem 1rem', color: '#475569', fontSize: '1.15rem', fontWeight: 'bold' }}>
                  {t.wiki.selectDeployPrompt}
              </div>
          )}
      </main>
    </div>
  );
}
