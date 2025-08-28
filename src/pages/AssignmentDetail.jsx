import { useEffect, useState, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import { api, apiPost } from "../utils/api";
import "../style/AssignmentDetail.css";

/** --- Yardımcılar --- */
function normalizeMulti3(m) {
  const norm = (arr) =>
    (Array.isArray(arr) ? Array.from(new Set(arr)) : [])
      .filter((x) => ["A", "B", "C", "D", "E"].includes(String(x).toUpperCase()))
      .map((x) => x.toUpperCase())
      .sort();
  const s1 = norm(m?.s1);
  const s2 = norm(m?.s2);
  const s3 = norm(m?.s3);
  return { s1, s2, s3 };
}

export default function AssignmentDetail() {
  const { id } = useParams(); // studentAssignmentId
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null); // { assignment, items }
  const [openHelp, setOpenHelp] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null); // finish sonucu
  const [error, setError] = useState(null);

  const pickMap = useMemo(() => {
    const m = {};
    if (data?.items) {
      for (const it of data.items) {
        if (it.state?.answerOption) m[it.id] = it.state.answerOption;
      }
    }
    return m;
  }, [data]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api(`/api/assignments-student/${id}/full`);
        setData(res);
      } catch (e) {
        setError(e.message || "Ödev yüklenemedi");
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const onPick = async (questionId, letter) => {
    try {
      await apiPost(`/api/assignments-student/${id}/answer`, {
        questionId,
        answerOption: letter,
      });
      setData((prev) => {
        if (!prev) return prev;
        const copy = { ...prev, items: prev.items.map((x) => ({ ...x })) };
        const it = copy.items.find((x) => x.id === questionId);
        if (it) {
          it.state = { ...(it.state || {}), status: "done", answerOption: letter };
        }
        return copy;
      });
    } catch (e) {
      setError(e.message || "Cevap kaydedilemedi");
    }
  };

  /** Yeni tip (multi3) için kaydetme */
  const onPickMulti3 = async (questionId, nextValue) => {
    try {
      const norm = normalizeMulti3(nextValue);
      await apiPost(`/api/assignments-student/${id}/answer`, {
        questionId,
        answerMulti3: norm,
      });
      setData((prev) => {
        if (!prev) return prev;
        const copy = { ...prev, items: prev.items.map((x) => ({ ...x })) };
        const it = copy.items.find((x) => x.id === questionId);
        if (it) {
          it.state = {
            ...(it.state || {}),
            status: "done",
            answerMulti3: norm,
          };
        }
        return copy;
      });
    } catch (e) {
      setError(e.message || "Cevap kaydedilemedi");
    }
  };

  const onFinish = async () => {
    try {
      setSubmitting(true);
      setError(null);
      const res = await apiPost(`/api/assignments-student/${id}/finish`, {});
      setResult(res.summary);
    } catch (e) {
      setError(e.message || "Ödev bitirilemedi");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="aw-wrap">
        <section className="aw-hero">
          <div className="aw-hero-title">Ödev yükleniyor…</div>
        </section>
      </div>
    );
  }
  if (!data) return <div className="aw-wrap">Kayıt bulunamadı.</div>;

  const { assignment, items } = data;

  return (
    <div className="aw-wrap">
      <section className="aw-hero">
        <div className="aw-hero-title">📘 {assignment.title}</div>
        <div className="pill">Bu ödev verildi (teslim tarihi yok)</div>
      </section>

      {error && <div className="aw-error">⚠️ {error}</div>}

      {result && (
        <div className="aw-top" style={{ marginBottom: 12 }}>
          <h2>🎉 Sonuç</h2>
          <p className="aw-sub">
            Başarı: <b>%{Math.round(result.scorePercent)}</b> • Tamamlanan soru:{" "}
            <b>{result.completedCount}/{result.questionCount}</b>
          </p>
        </div>
      )}

      <div className="aw-list">
        {items.map((it, idx) => {
          const picked = pickMap[it.id] ?? it.state?.answerOption ?? null;
          const q = it.question || {};

          return (
            <div key={it.id} className="aw-qcard">
              <div className="aw-qhead">
                <div className="qidx">Soru {idx + 1}</div>
                <span className="tag small">{it.state?.status || "—"}</span>
              </div>

              {/* Soru görseli */}
              {q.imageUrl && (
                <div className="img-card">
                  <img src={q.imageUrl} alt={`soru-${idx + 1}`} />
                </div>
              )}

              {/* === KLASİK TEST — ŞIKLAR ALT ALTA === */}
              {q?.options &&
                Object.values(q.options).some(Boolean) &&
                (q.type !== "multi3") && (
                  <div className="choices-col" role="listbox" aria-label="Seçenekler">
                    {["A", "B", "C", "D", "E"].map((k) => {
                      const img = q.options[k];
                      if (!img) return null;
                      const active = picked === k;
                      return (
                        <button
                          key={k}
                          className={`opt ${active ? "active" : ""}`}
                          aria-pressed={active}
                          onClick={() => onPick(it.id, k)}
                        >
                          <div className="lbl">Seçenek {k}</div>
                          <img className="opt-img" src={img} alt={`secenek-${k}`} />
                        </button>
                      );
                    })}
                  </div>
                )}

              {/* === YENİ TİP: multi3 === */}
              {q?.type === "multi3" && (
                <Multi3Picker
                  value={it.state?.answerMulti3 || { s1: [], s2: [], s3: [] }}
                  onChange={(next) => onPickMulti3(it.id, next)}
                />
              )}

              {/* Yardım butonu + geri */}
              <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                <button
                  className="btn"
                  onClick={() =>
                    setOpenHelp((p) => ({ ...p, [it.id]: !p[it.id] }))
                  }
                >
                  {openHelp[it.id] ? "Yardımı Gizle" : "Yardım (Örnek) Göster"}
                </button>
                <Link className="btn btn-ghost" to="/student/homework">
                  Ödev Kutusuna Dön
                </Link>
              </div>

              {/* Yardım paneli */}
              <div className={`aw-help ${openHelp[it.id] ? "open" : ""}`}>
                {!it.helper && (
                  <div className="aw-sub">Bu blok için örnek soru bulunamadı.</div>
                )}
                {it.helper?.imageUrl && (
                  <>
                    <div className="aw-hero-title" style={{ fontSize: "1rem", marginTop: 4 }}>
                      Örnek Soru
                    </div>
                    <div className="img-card" style={{ marginTop: 6 }}>
                      <img src={it.helper.imageUrl} alt="ornek-soru" />
                    </div>
                  </>
                )}
                {(it.helper?.answerImageUrl ||
                  (it.helper?.options &&
                    Object.values(it.helper.options).some(Boolean))) && (
                  <div style={{ marginTop: 10 }}>
                    <div className="aw-hero-title" style={{ fontSize: "1rem" }}>
                      Örnek Çözüm / Doğru Şık
                    </div>
                    {it.helper.answerImageUrl && (
                      <div className="img-card" style={{ marginTop: 6 }}>
                        <img src={it.helper.answerImageUrl} alt="ornek-cozum" />
                      </div>
                    )}
                    {it.helper?.options &&
                      Object.values(it.helper.options).some(Boolean) && (
                        <div className="choices-col" style={{ marginTop: 8 }}>
                          {["A", "B", "C", "D", "E"].map((k) => {
                            const img = it.helper.options[k];
                            if (!img) return null;
                            return (
                              <div key={k} className="opt" aria-hidden="true">
                                <div className="lbl">Seçenek {k}</div>
                                <img className="opt-img" src={img} alt={`ornek-secenek-${k}`} />
                              </div>
                            );
                          })}
                        </div>
                      )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ödevi Bitir */}
      <div style={{ marginTop: 16, display: "flex", gap: 10 }}>
        <button
          className="btn btn-primary"
          onClick={onFinish}
          disabled={submitting}
        >
          {submitting ? "Hesaplanıyor…" : "Ödevi Bitir"}
        </button>
        <Link className="btn btn-ghost" to="/student/homework">
          Ödev Kutusuna Dön
        </Link>
      </div>
    </div>
  );
}

/** --- Bileşen: 3 alt-soru, her biri 2 kutucuk + menü --- */
function Multi3Picker({ value, onChange }) {
  const v = value || { s1: [], s2: [], s3: [] };

  const setAt = (sKey, slotIdx, choice) => {
    const next = {
      s1: Array.isArray(v.s1) ? [...v.s1] : [],
      s2: Array.isArray(v.s2) ? [...v.s2] : [],
      s3: Array.isArray(v.s3) ? [...v.s3] : [],
    };
    const arr = next[sKey];
    const clean = (x) => (x ? x.toUpperCase() : null);

    const c = clean(choice);
    if (!c) {
      arr[slotIdx] = undefined;
    } else {
      arr[slotIdx] = c;
    }

    next[sKey] = arr.filter(Boolean).slice(0, 2);
    onChange?.(next);
  };

  return (
    <div className="multi3-wrap">
      {["s1", "s2", "s3"].map((key, i) => (
        <div key={key} className="multi3-row">
          <div className="multi3-label">{i + 1}.</div>
          <ChoiceBox
            value={v[key]?.[0] || ""}
            onSelect={(c) => setAt(key, 0, c)}
          />
          <ChoiceBox
            value={v[key]?.[1] || ""}
            onSelect={(c) => setAt(key, 1, c)}
          />
        </div>
      ))}
      <div className="aw-sub" style={{ fontSize: ".85rem", marginTop: 6 }}>
        Hər alt-sual üçün ən az 1, ən çox 2 cavab seçilə bilər.
      </div>
    </div>
  );
}

/** --- Tek kutucuk + popover menüsü --- */
function ChoiceBox({ value, onSelect }) {
  const [open, setOpen] = useState(false);
  const label = !value ? "—" : String(value).toUpperCase();
  return (
    <div className="choicebox" onBlur={() => setOpen(false)} tabIndex={0}>
      <button
        type="button"
        className={`choicebox-btn ${value ? "on" : ""}`}
        onClick={() => setOpen((x) => !x)}
      >
        {label}
      </button>
      {open && (
        <div className="choicebox-menu">
          <button onMouseDown={() => onSelect(null)}>boş</button>
          {["A", "B", "C", "D", "E"].map((k) => (
            <button key={k} onMouseDown={() => onSelect(k)}>
              {k}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
