import { useEffect, useState, useCallback, useMemo } from "react";
import { api } from "../utils/api";
import { Link, useParams } from "react-router-dom";

export default function AssignmentStats() {
  const { id } = useParams();
  const [stats, setStats] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [groupAvg, setGroupAvg] = useState([]);
  const [studentsPerf, setStudentsPerf] = useState([]);
  const [zoomSrc, setZoomSrc] = useState(null);

  // data fetch
  useEffect(() => {
    (async () => {
      try {
        const a = await api(`/api/assignments-admin/${id}`);
        setAssignment(a.assignment);

        const s = await api(`/api/assignments-admin/${id}/stats`);
        setStats(s.stats);
        setGroupAvg(s.groupAverages || []);
        setStudentsPerf(s.studentsPerf || []);
      } catch (e) {
        alert(e.message);
      }
    })();
  }, [id]);

  // ESC ile zoom kapat
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") setZoomSrc(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openZoom = useCallback((src) => setZoomSrc(src || null), []);
  const closeZoom = useCallback(() => setZoomSrc(null), []);

  // sadece sıralama (varsayılan: adı göre)
  const [sortKey, setSortKey] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const sortedStudents = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    const arr = [...(studentsPerf || [])];
    arr.sort((a, b) => {
      if (sortKey === "redoCount") return ((a.redoCount || 0) - (b.redoCount || 0)) * dir;
      if (sortKey === "firstPercent") return ((a.firstPercent || 0) - (b.firstPercent || 0)) * dir;
      if (sortKey === "lastPercent") return ((a.lastPercent || 0) - (b.lastPercent || 0)) * dir;
      return a.fullName.localeCompare(b.fullName) * dir; // name
    });
    return arr;
  }, [studentsPerf, sortKey, sortDir]);

  if (!assignment || !stats) return <div style={{ padding: 20 }}>Yükleniyor…</div>;

  const perQ = stats.perQuestion || {};
  const qList = (assignment.items || []).map((it, idx) => ({
    id: String(it.questionId._id),
    img: it.questionId.imageUrl,
    order: idx + 1,
  }));

  return (
    <div style={{ maxWidth: 1100, margin: "20px auto", padding: 16 }}>
      <h2>Ödev İstatistikleri</h2>
      <div style={{ marginBottom: 10 }}>
        <b>Ödev:</b> {assignment.title} • <b>Gruplar:</b>{" "}
        {assignment.groupNames.join(", ")}
      </div>

      {/* Üst KPI’lar */}
      <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(2,minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Öğrenci Sayısı" value={stats.totalStudents} />
        <Stat label="Ortalama %" value={`${stats.avgScorePercent}%`} />
      </div>

      {/* Grup ortalamaları */}
      <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, marginBottom: 16 }}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Sınıf (Grup) Ortalamaları</div>
        {groupAvg.length === 0 ? (
          <div style={{ opacity: 0.7 }}>Henüz teslim yok.</div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
            {groupAvg.map((g) => (
              <div key={g.groupName} style={{ border: "1px solid #eee", borderRadius: 8, padding: 10 }}>
                <div style={{ fontSize: 12, opacity: 0.7 }}>{g.groupName}</div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{g.avgScorePercent}%</div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>Teslim: {g.submittedCount}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Öğrenci tekrar performansı */}
      <h3>Öğrenci Tekrar Performansı</h3>
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
        <thead>
          <tr>
            <Th label="Ad Soyad" sortKey="name" sortKeyState={sortKey} sortDir={sortDir} setSortKey={setSortKey} setSortDir={setSortDir}/>
            <Th label="Grup" />
            <Th label="Tekrar" sortKey="redoCount" sortKeyState={sortKey} sortDir={sortDir} setSortKey={setSortKey} setSortDir={setSortDir}/>
            <Th label="İlk %" sortKey="firstPercent" sortKeyState={sortKey} sortDir={sortDir} setSortKey={setSortKey} setSortDir={setSortDir}/>
            <Th label="Son %" sortKey="lastPercent" sortKeyState={sortKey} sortDir={sortDir} setSortKey={setSortKey} setSortDir={setSortDir}/>
          </tr>
        </thead>
        <tbody>
          {sortedStudents.map((s) => (
            <tr key={s._id} style={{ borderTop: "1px solid #eee" }}>
              <td>{s.fullName}</td>
              <td>{s.group}</td>
              <td>{s.redoCount}</td>
              <td>{s.firstPercent ?? "—"}</td>
              <td>{s.lastPercent ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Soru bazında */}
      <h3>Soru Bazında</h3>
      <div style={{ display: "grid", gap: 12 }}>
        {qList.map((q) => {
          const row = perQ[q.id] || { done: 0, correct: 0, wrong: 0, blank: 0, wrongUsers: [], blankUsers: [] };
          return (
            <div key={q.id} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12 }}>
              <div style={{ display: "flex", gap: 12 }}>
                {q.img && (
                  <button
                    type="button"
                    onClick={() => openZoom(q.img)}
                    title="Büyüt (projeksiyon)"
                    style={{ border: 0, background: "transparent", padding: 0, cursor: "zoom-in" }}
                  >
                    <img src={q.img} alt="" style={{ width: 140, borderRadius: 6, objectFit: "cover", display: "block" }} />
                    <div style={{ fontSize: 12, opacity: 0.7, textAlign: "center", marginTop: 4 }}>
                      Soru {q.order} • Büyüt
                    </div>
                  </button>
                )}

                <div style={{ flex: 1, display: "grid", gap: 6 }}>
                  <div><b>Cevaplayan:</b> {row.done}</div>
                  <div><b>Doğru:</b> {row.correct} • <b>Yanlış:</b> {row.wrong} • <b>Boş:</b> {row.blank}</div>
                  <ListLine title="Yanlış Yapanlar" users={row.wrongUsers} />
                  <ListLine title="Boş Bırakanlar" users={row.blankUsers} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: 24, textAlign: "center" }}>
        <Link
          to="/admin/assignments/new"
          style={{
            display: "inline-block",
            padding: "10px 18px",
            borderRadius: 8,
            background: "#2563eb",
            color: "white",
            fontWeight: 600,
            textDecoration: "none",
            boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
            transition: "all 0.2s ease-in-out",
          }}
        >
          ← Admin Panel
        </Link>
      </div>

      {zoomSrc && (
        <div onClick={closeZoom} style={{ position: "fixed", inset: 0, background: "#fff", zIndex: 9999, cursor: "zoom-out" }}>
          <div style={{ position: "absolute", top: 24, left: "50%", transform: "translateX(-50%)", maxWidth: "92vw", maxHeight: "92vh" }}>
            <img src={zoomSrc} alt="zoom" style={{ display: "block", maxWidth: "92vw", maxHeight: "92vh", objectFit: "contain", boxShadow: "0 2px 12px rgba(0,0,0,.12)" }}/>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12 }}>
      <div style={{ fontSize: 12, opacity: 0.7 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700 }}>{value}</div>
    </div>
  );
}

function ListLine({ title, users }) {
  const [open, setOpen] = useState(false);
  const names = (users || []).map((u) => `${u.fullName} (${u.group})`);
  const preview = names.slice(0, 4).join(", ");
  return (
    <div>
      <div style={{ fontWeight: 600, marginTop: 4 }}>{title}</div>
      {names.length === 0 ? (
        <div style={{ opacity: 0.7, fontSize: 13 }}>—</div>
      ) : (
        <>
          <div style={{ fontSize: 13 }}>
            {open ? names.join(", ") : preview}
            {names.length > 4 && !open ? " …" : ""}
          </div>
          {names.length > 4 && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              style={{ marginTop: 4, fontSize: 12, border: "1px solid #e5e7eb", padding: "2px 8px", borderRadius: 6, background: "white", cursor: "pointer" }}
            >
              {open ? "Gizle" : "Tümünü Göster"}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Th({ label, sortKey, sortKeyState, sortDir, setSortKey, setSortDir }) {
  const active = sortKey && sortKeyState === sortKey;
  const toggle = () => {
    if (active) setSortDir(sortDir === "asc" ? "desc" : "asc");
    setSortKey(sortKey);
  };
  return (
    <th
      onClick={sortKey ? toggle : undefined}
      style={{ textAlign: "left", cursor: sortKey ? "pointer" : "default", padding: 6 }}
    >
      {label} {active ? (sortDir === "asc" ? "▲" : "▼") : ""}
    </th>
  );
}
