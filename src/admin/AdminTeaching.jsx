// src/admin/AdminTeaching.jsx
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, apiPost } from "../utils/api";  // api artık { get, post, ... } obje
import GroupCard from "./GroupCard";
import "../style/AdminTeaching.css";
import "../style/AssignmentCreate.css";

const MODES = [
  { key: "teach",   label: "Soru Anlatımı" },
  { key: "control", label: "Ödev Kontrol" },
  { key: "assign",  label: "Ödev Ver" },
];

const fmt = (t) => { try { return new Date(t).toLocaleString(); } catch { return t; } };
const CAT_LABEL = { math: "Sayısal", geometry: "Geometri" };

export default function AdminTeaching() {
  // üst filtre
  const [groups, setGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState("");
  const [category, setCategory] = useState("sayisal"); // sayisal | geometri
  const [mode, setMode] = useState("control");

  // teach
  const [teachLoading, setTeachLoading] = useState(false);
  const [latest, setLatest] = useState(null);
  const [analysis, setAnalysis] = useState(null);

  // assign init
  const [initLoading, setInitLoading] = useState(false);
  const [users, setUsers] = useState([]);
  const [sections, setSections] = useState([]);
  const [topics, setTopics] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [questions, setQuestions] = useState([]);

  const [selGroups, setSelGroups] = useState([]);
  const [selTopics, setSelTopics] = useState(new Set());
  const [activeCat, setActiveCat] = useState("math");

  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(null);

  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [assignments, setAssignments] = useState([]);

  // ==== ÜST: grup listesi ====
  useEffect(() => {
    (async () => {
      try {
        // backend: [{ _id:"9/A", name:"9/A" }, ...]
        const data = await api.get("/api/assignments-admin/teach/groups");
        setGroups(data || []);
      } catch (e) {
        console.error("groups error:", e);
      }
    })();
  }, []);

  // ==== TEACH: son ödev + analiz ====
  useEffect(() => {
    const run = async () => {
      if (mode !== "teach" || !selectedGroup || !category) {
        setLatest(null);
        setAnalysis(null);
        return;
      }
      setTeachLoading(true);
      try {
        const last = await api.get("/api/assignments-admin/teach/latest", {
          params: { groupName: selectedGroup, category },
        });
        setLatest(last || null);

        if (last?._id) {
          const ana = await api.get(`/api/assignments-admin/teach/analysis/${last._id}`, {
            params: { groupName: selectedGroup, category },
          });
          setAnalysis(ana || null);
        } else {
          setAnalysis(null);
        }
      } catch (e) {
        console.error("teach load error:", e);
        setLatest(null);
        setAnalysis(null);
      } finally {
        setTeachLoading(false);
      }
    };
    run();
  }, [mode, selectedGroup, category]);

  // ==== ASSIGN: başlangıç dataları (sadece assign modunda yükle) ====
  useEffect(() => {
    if (mode !== "assign") return;
    (async () => {
      setInitLoading(true);
      try {
        const [u, s, t, b, q] = await Promise.all([
          api.get("/api/users"),
          api.get("/api/sections"),
          api.get("/api/topics"),
          api.get("/api/blocks"),
          api.get("/api/questions"),
        ]);
        setUsers(u || []);
        setSections(s || []);
        setTopics(t || []);
        setBlocks(b || []);
        setQuestions(q || []);
      } catch (e) {
        console.error(e);
        alert(e.message || "Veriler yüklenemedi");
      } finally {
        setInitLoading(false);
      }
    })();
  }, [mode]);

  // ASSIGN: Son ödevler listesi
  async function loadAssignments() {
    try {
      setListError("");
      setListLoading(true);
      const res = await api.get("/api/assignments-admin", { params: { withSummary: 1 } });
      setAssignments(res.list || []);
    } catch (e) {
      console.error(e);
      setListError(e?.message || "Liste alınamadı");
      setAssignments([]);
    } finally {
      setListLoading(false);
    }
  }
  useEffect(() => { if (mode === "assign") loadAssignments(); }, [mode]);

  // ASSIGN: hesaplamalar
  const groupNames = useMemo(() => {
    const set = new Set(users.map(u => u.group).filter(Boolean));
    return Array.from(set).sort();
  }, [users]);

  const topicsBySection = useMemo(() => {
    const by = new Map();
    for (const t of topics) {
      const k = String(t.sectionId);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(t);
    }
    for (const [, arr] of by) arr.sort((a,b)=>(a.order||0)-(b.order||0));
    return by;
  }, [topics]);

  const sectionsByCat = useMemo(() => {
    const out = { math: [], geometry: [] };
    for (const s of sections) (out[s.category || "math"] || out.math).push(s);
    return out;
  }, [sections]);

  const topicAvailCount = useMemo(() => {
    const blockToTopic = new Map(blocks.map(b => [String(b._id), String(b.topicId)]));
    const hwQs = questions.filter(q => q.type === "homework" || q.group === "ev ödevi");
    const count = new Map();
    for (const q of hwQs) {
      const tId = blockToTopic.get(String(q.blockId));
      if (!tId) continue;
      count.set(tId, (count.get(tId) || 0) + 1);
    }
    return count;
  }, [blocks, questions]);

  const totalTopicsSelected = selTopics.size;
  const totalQuestionsWillInclude = useMemo(() => {
    let sum = 0;
    for (const id of selTopics) sum += (topicAvailCount.get(String(id)) || 0);
    return sum;
  }, [selTopics, topicAvailCount]);

  const toggleTopic = (id) => {
    const n = new Set(selTopics);
    const key = String(id);
    if (n.has(key)) n.delete(key); else n.add(key);
    setSelTopics(n);
  };

  // ASSIGN: create
  const create = async () => {
    if (selGroups.length === 0 || selTopics.size === 0) {
      alert("Grup ve konu seçmelisiniz.");
      return;
    }
    setCreating(true);
    try {
      const body = {
        groupNames: selGroups,
        topicIds: Array.from(selTopics),
        publishNow: true
      };
      const res = await apiPost("/api/assignments-admin/create-by-topics", body);
      setCreated(res.assignment);
      alert(`Ödev oluşturuldu. Toplam soru: ${res.counts?.questions ?? "?"}`);
      await loadAssignments();
    } catch (e) {
      alert(e.message);
    } finally {
      setCreating(false);
    }
  };

  async function onDelete(id) {
    if (!confirm("Bu ödevi silmek istiyor musunuz? (Öğrencilerden de kalkar)")) return;
    try {
      await api.delete(`/api/assignments-admin/${id}`);
      await loadAssignments();
    } catch (e) {
      alert(e.message || "Silinemedi");
    }
  }
  async function onTogglePublish(a) {
    try {
      if (a.isPublished) {
        await apiPost(`/api/assignments-admin/${a._id}/unpublish`, {});
      } else {
        await apiPost(`/api/assignments-admin/${a._id}/publish`, {});
      }
      await loadAssignments();
    } catch (e) {
      alert(e.message || "İşlem başarısız");
    }
  }

  // ==== RENDER ====
  return (
    <div className="teach">
      {/* ÜST CAM BAŞLIK */}
      <section className="teach__header glass">
        <div className="teach__titleWrap">
          <h1 className="teach__title">Öğretim Paneli</h1>
          <p className="teach__subtitle">Grup • Branş • Mod seç — tek panelden yönet</p>
        </div>

        <div className="teach__filters">
          {/* Grup */}
          <label className="teach__field">
            <span className="teach__label">Grup</span>
            <select
              className="teach__select"
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
            >
              <option value="">Seç</option>
              {groups.map((g) => (
                <option key={g._id} value={g._id}>{g.name}</option>
              ))}
            </select>
          </label>

          {/* Branş */}
          <div className="teach__seg" role="group" aria-label="Branş">
            <button
              className={`teach__segBtn ${category === "sayisal" ? "is-active" : ""}`}
              onClick={() => setCategory("sayisal")}
              aria-pressed={category === "sayisal"}
            >
              Sayısal
            </button>
            <button
              className={`teach__segBtn ${category === "geometri" ? "is-active" : ""}`}
              onClick={() => setCategory("geometri")}
              aria-pressed={category === "geometri"}
            >
              Geometri
            </button>
          </div>

          {/* Modlar */}
          <div className="teach__tabs" role="tablist" aria-label="Modlar">
            {MODES.map((m) => (
              <button
                key={m.key}
                role="tab"
                aria-selected={mode === m.key}
                className={`teach__tab ${mode === m.key ? "is-active" : ""}`}
                onClick={() => setMode(m.key)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* İÇERİK */}
      <section className="teach__content">
        {/* ==== ÖDEV VER ==== */}
        {mode === "assign" && (
          <div className="ac-wrap" style={{ padding: 0 }}>
            {/* Son Ödevler */}
            <div className="ac-card" style={{ marginBottom: 18 }}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div className="ac-title" style={{ fontSize: 18, margin: 0 }}>Son Ödevler</div>
                <button className="mini" onClick={loadAssignments}>Yenile</button>
              </div>

              {listLoading ? (
                <div>Yükleniyor…</div>
              ) : listError ? (
                <div style={{color:"#b91c1c"}}>{listError}</div>
              ) : !assignments.length ? (
                <div>Henüz ödev yok.</div>
              ) : (
                <div className="assn-table">
                  <div className="assn-head">
                    <div>Tarih</div>
                    <div>Gruplar</div>
                    <div>Konular</div>
                    <div>Soru</div>
                    <div>Yayın</div>
                    <div>Aksiyon</div>
                  </div>
                  {assignments.map(a => (
                    <div className="assn-row" key={a._id}>
                      <div>
                        <div className="muted">{a.dateKey}</div>
                        <div className="tiny">{fmt(a.createdAt)}</div>
                      </div>
                      <div>{(a.groupNames || []).join(", ")}</div>
                      <div title={(a.topicNames || []).join(", ")}>
                        {(a.topicNames || []).slice(0,3).join(", ")}
                        {(a.topicNames || []).length > 3 ? " …" : ""}
                      </div>
                      <div>{a.questionCount}</div>
                      <div>
                        <span className={`badge ${a.isPublished ? "pub" : "unpub"}`}>
                          {a.isPublished ? "Yayında" : "Taslak"}
                        </span>
                      </div>
                      <div className="acts">
                        <Link className="mini" to={`/admin/assignments/${a._id}/stats`}>İstatistik</Link>
                        <button className="mini" onClick={() => onTogglePublish(a)}>
                          {a.isPublished ? "Yayından Kaldır" : "Yayınla"}
                        </button>
                        <button className="mini danger" onClick={() => onDelete(a._id)}>Sil</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Oluşturma Alanı */}
            <div className="ac-grid">
              {/* SOL — grup seçimi + özet + oluştur */}
              <div className="ac-card">
                <h3>Gruplar</h3>
                <div className="ac-chiplist" style={{ marginBottom: 10 }}>
                  {groupNames.map(g => {
                    const on = selGroups.includes(g);
                    return (
                      <div
                        key={g}
                        className={`ac-chip ${on ? "on" : ""}`}
                        onClick={() =>
                          setSelGroups(prev => on ? prev.filter(x => x !== g) : [...prev, g])
                        }
                      >
                        {g}
                      </div>
                    );
                  })}
                </div>

                <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                  <div className="ac-card" style={{ padding: 10 }}>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <div className="ac-kpi"><b>Seçili Grup:</b> {selGroups.length}</div>
                      <div className="ac-kpi"><b>Seçili Konu:</b> {totalTopicsSelected}</div>
                      <div className="ac-kpi"><b>Toplam Soru (tahmini):</b> {totalQuestionsWillInclude}</div>
                    </div>
                  </div>

                  <button
                    className="ac-btn"
                    disabled={creating || selGroups.length===0 || selTopics.size===0 || initLoading}
                    onClick={create}
                  >
                    {creating ? "Oluşturuluyor…" : "Ödevi Oluştur"}
                  </button>

                  {created && (
                    <div className="ac-card" style={{ marginTop: 6 }}>
                      <div><b>ID:</b> {created._id}</div>
                      <div><b>Yayın:</b> {created.isPublished ? "Evet" : "Hayır"}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* SAĞ — bölümler & konular */}
              <div className="ac-card">
                <div className="ac-tabs">
                  {["math", "geometry"].map(cat => (
                    <button
                      key={cat}
                      className={`ac-tab ${activeCat===cat?"active":""}`}
                      onClick={() => setActiveCat(cat)}
                    >
                      {CAT_LABEL[cat]}
                    </button>
                  ))}
                </div>

                {initLoading ? (
                  <div>Yükleniyor…</div>
                ) : (
                  (sectionsByCat[activeCat] || []).map(sec => {
                    const tList = (new Map(topicsBySection)).get(String(sec._id)) || [];
                    if (!tList.length) return null;
                    return (
                      <div key={sec._id} style={{ marginBottom: 14 }}>
                        <div className="ac-section">{sec.name}</div>
                        <div style={{ display: "grid", gap: 8 }}>
                          {tList.map(t => {
                            const selected = selTopics.has(String(t._id));
                            const available = topicAvailCount.get(String(t._id)) || 0;
                            return (
                              <button
                                key={t._id}
                                className="ac-topic-row"
                                style={{ cursor: "pointer", borderColor: selected ? "#4f46e5" : undefined }}
                                onClick={() => toggleTopic(t._id)}
                                title={selected ? "Seçildi" : "Seç"}
                              >
                                <div className="ac-topic-name">{t.name}</div>
                                <div className="ac-available">Soru: {available}</div>
                                <div className="ac-chip" style={{ pointerEvents: "none" }}>
                                  {selected ? "Seçildi" : "Seç"}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==== ÖDEV KONTROL ==== */}
        {mode === "control" && (
          <div className="card glass" style={{ padding: 0 }}>
            {!selectedGroup ? (
              <div className="empty" style={{ padding: 16 }}>
                Ödevleri kontrol etmek için önce bir grup seç.
              </div>
            ) : (
              <div className="embed"><GroupCard groupName={selectedGroup} /></div>
            )}
          </div>
        )}

        {/* ==== SORU ANLATIMI ==== */}
        {mode === "teach" && (
          <TeachSection loading={teachLoading} latest={latest} analysis={analysis} />
        )}
      </section>
    </div>
  );
}

/* ================= TEACH alt bölümü ================= */
function TeachSection({ loading, latest, analysis }) {
  if (loading) return <div className="card glass" style={{padding:16}}><div className="skeleton">Yükleniyor…</div></div>;
  if (!latest)  return <div className="card glass" style={{padding:16}}><div className="empty">Bu kriterlere uygun en son ödev bulunamadı.</div></div>;

  return (
    <>
      <div className="card glass" style={{padding:16}}>
        <div className="card__head">
          <div>
            <div className="meta-label">En Son Ödev</div>
            <div className="meta-title">
              #{latest._id} • {new Date(latest.createdAt).toLocaleString()}
            </div>
          </div>
          <span className="badge">Toplam Soru: {latest.questionCount || 0}</span>
        </div>
      </div>

      {analysis?.notSubmitted?.length > 0 && (
        <div className="card glass card--warn" style={{padding:16}}>
          <div className="card__head"><h3>Teslim Etmeyenler</h3></div>
          <ul className="list">
            {analysis.notSubmitted.map((s) => (
              <li key={s._id}>{s.fullName}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="card glass" style={{padding:16}}>
        <div className="card__head"><h3>Soru Bazlı Analiz</h3></div>
        <div className="qgrid">
          {(analysis?.questions || []).map((q) => (
            <QuestionRow key={q.questionId} q={q} />
          ))}
        </div>
      </div>
    </>
  );
}

function QuestionRow({ q }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="qrow">
      <div className="qrow__top">
        <strong className="qrow__title">Soru {q.order}</strong>
        <div className="qrow__stats">
          <Stat label="Doğru"  value={q.stats.correctCount} />
          <Stat label="Yanlış" value={q.stats.wrongCount} />
          <Stat label="Boş"    value={q.stats.blankCount} />
          <button className="btn btn--ghost" onClick={() => setOpen(v => !v)}>
            {open ? "Gizle" : "Detay"}
          </button>
        </div>
      </div>

      {open && (
        <div className="qrow__detail">
          <ListCard title="Yanlış Yapanlar" items={q.wrong} />
          <ListCard title="Boş Bırakanlar"  items={q.blank} />
          <ListCard title="Doğru Yapanlar"  items={q.correct} />
        </div>
      )}
    </div>
  );
}

/* ================= küçük bileşenler ================= */
function Stat({ label, value }) {
  return (
    <span className="stat">
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
    </span>
  );
}

function ListCard({ title, items }) {
  return (
    <div className="listCard">
      <div className="listCard__title">{title}</div>
      {items?.length ? (
        <ul className="list">{items.map((s) => <li key={s._id}>{s.fullName}</li>)}</ul>
      ) : (
        <div className="empty muted">—</div>
      )}
    </div>
  );
}
