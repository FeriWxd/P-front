// src/admin/QuestionsList.jsx
import { useEffect, useMemo, useState } from "react";
import { apiGet, apiDelete, apiPatch } from "../utils/api";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import "../style/QuestionsList.css";

// Geometri bölüm adları
const GEOMETRY_SECTION_NAMES = new Set([
  "Həndəsənin əsas anlayışları",
  "Üçbucaqlar",
  "Çoxbucaqlılar. Dördbucaqlılar",
  "Çevrə və dairə",
]);

function QuestionsList() {
  const [questions, setQuestions] = useState([]);
  const [topics, setTopics] = useState([]);     // [{_id,name,sectionId}]
  const [sections, setSections] = useState([]); // [{_id,name,order}]
  const [selectedTopicId, setSelectedTopicId] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [topicBlocks, setTopicBlocks] = useState([]); // seçili konu blokları
  const [blocksIndex, setBlocksIndex] = useState({}); // blockId -> {topicId, blockNumber}

  // Sekme: "sayisal" | "geometri"
  const [catFilter, setCatFilter] = useState("sayisal");
  const [orderNonce, setOrderNonce] = useState(0); // sürükle-bırak sonrası re-render tetikleyici

  // INLINE EDIT state’leri
  const [editTopicId, setEditTopicId] = useState(null);
  const [editTopicName, setEditTopicName] = useState("");

  // ---- Helpers ----
  const isExample = (q) => q.group === "örnek" || q.type === "example";
  const groupLabel = (q) =>
    q.group === "örnek" ? "Örnek" :
    q.group === "ev ödevi" ? "Ev Ödevi" :
    q.type === "example" ? "Örnek" : "Ev Ödevi";

  const questionImage = (q) => q.questionImage || q.imageUrl || "";
  const answerImage   = (q) => q.answerImageUrl || q.answerImage || "";
  const variantImage  = (q, key) => q[`answerImage_${key}`] || "";

  const isGeometrySection = (secName = "") => GEOMETRY_SECTION_NAMES.has(secName.trim());
  const isSayisalSection  = (secName = "") => !isGeometrySection(secName);

  const orderKey = catFilter === "geometri" ? "topicsOrder_v2_geometri" : "topicsOrder_v2_sayisal";
  const savedIds = useMemo(() => {
    try { return JSON.parse(localStorage.getItem(orderKey) || "[]"); }
    catch { return []; }
  }, [orderKey, orderNonce]);

  // ---- sections güvenli diziye normalize ----
  const sectionsArr = useMemo(
    () => (Array.isArray(sections) ? sections : (sections?.items || sections?.list || [])),
    [sections]
  );

  const sectionsById = useMemo(() => {
    const m = new Map();
    sectionsArr.forEach((s) => m.set(String(s._id), s));
    return m;
  }, [sectionsArr]);

  const topicCategory = (t) => {
    const sec = sectionsById.get(String(t.sectionId));
    if (!sec) return "sayisal";
    return isGeometrySection(sec.name) ? "geometri" : "sayisal";
  };

  // Görünen bölümler (sekmeye göre)
  const visibleSections = useMemo(() => {
    return sectionsArr.filter((s) =>
      catFilter === "geometri" ? isGeometrySection(s.name) : isSayisalSection(s.name)
    );
  }, [sectionsArr, catFilter]);

  // Görünen konular (sekmeye göre)
  const visibleTopics = useMemo(() => {
    const secIds = new Set(visibleSections.map((s) => String(s._id)));
    return topics.filter((t) => secIds.has(String(t.sectionId)));
  }, [topics, visibleSections]);

  // savedIds’e göre bir diziyi sıralayan yardımcı
  const sortBySaved = (arr) => {
    const idx = new Map(savedIds.map((id, i) => [String(id), i]));
    return arr.slice().sort((a, b) => {
      const ia = idx.has(String(a._id)) ? idx.get(String(a._id)) : 1e9;
      const ib = idx.has(String(b._id)) ? idx.get(String(b._id)) : 1e9;
      return ia - ib || a.name.localeCompare(b.name);
    });
  };

  // Soru blok numarası
  const blockNumberOf = (q) => {
    if (Number.isInteger(q.blockNumber)) return q.blockNumber;
    if (q.block?.blockNumber != null)    return q.block.blockNumber;
    const viaIdx = blocksIndex[String(q.blockId)]?.blockNumber;
    return viaIdx != null ? viaIdx : null;
  };

  // Seçili konuya ait sorular
  const filtered = useMemo(() => {
    if (!questions.length || !selectedTopicId) return [];
    return questions.filter((q) => {
      const viaIdx = blocksIndex[String(q.blockId)]?.topicId;
      const t = q.topicId || q.block?.topicId || viaIdx;
      return String(t) === String(selectedTopicId);
    });
  }, [questions, selectedTopicId, blocksIndex]);

  // API blokları boşsa, sorulardan blok grupları üret
  const makeGroupsFromFiltered = (arr) => {
    const map = new Map();
    for (const q of arr) {
      const bnRaw = blockNumberOf(q);
      const key = bnRaw != null ? `num:${bnRaw}` : q.blockId ? `id:${q.blockId}` : `id:${q._id}`;
      const display = bnRaw != null ? (bnRaw === 0 ? 1 : bnRaw) : null;
      const title = display ? `Blok ${display}` : "Blok";
      if (!map.has(key)) map.set(key, { key, title, items: [] });
      map.get(key).items.push(q);
    }
    return Array.from(map.values()).sort((a, b) => {
      const an = a.title.match(/\d+/) ? parseInt(a.title.match(/\d+/)[0], 10) : 1e9;
      const bn = b.title.match(/\d+/) ? parseInt(b.title.match(/\d+/)[0], 10) : 1e9;
      return an - bn;
    });
  };

  // ---- Load ----
  useEffect(() => {
    (async () => {
      await Promise.all([loadSections(), loadBlocksAll(), loadTopics(), loadQuestions()]);
    })();
  }, []);

  const loadSections = async () => {
    try {
      const data = await apiGet("/api/sections");
      const arr = Array.isArray(data) ? data : (data?.items || data?.list || []);
      setSections(arr);
    } catch {
      setSections([]);
    }
  };

  const loadTopics = async () => {
    try {
      const t = await apiGet("/api/topics");
      const arr = Array.isArray(t) ? t : (t?.items || t?.list || []);
      const list = arr.map((x) => ({ _id: x._id, name: x.name, sectionId: x.sectionId }));
      setTopics(list);

      // İlk kez geliyorsa kategori başına varsayılan sırayı kaydet
      setTimeout(() => {
        const byCat = { sayisal: [], geometri: [] };
        list.forEach((tp) => {
          const cat = topicCategory(tp);
          byCat[cat].push(String(tp._id));
        });
        ["sayisal", "geometri"].forEach((cat) => {
          const key = cat === "geometri" ? "topicsOrder_v2_geometri" : "topicsOrder_v2_sayisal";
          if (!localStorage.getItem(key)) {
            localStorage.setItem(key, JSON.stringify(byCat[cat]));
          }
        });
      }, 0);
    } catch {
      setTopics([]);
    }
  };

  const loadBlocksAll = async () => {
    try {
      const blocks = await apiGet("/api/blocks");
      const arr = Array.isArray(blocks) ? blocks : (blocks?.items || blocks?.list || []);
      const idx = {};
      arr.forEach((b) => {
        idx[String(b._id)] = {
          topicId: b.topicId ? String(b.topicId) : null,
          blockNumber: b.blockNumber ?? null,
        };
      });
      setBlocksIndex(idx);
    } catch {
      setBlocksIndex({});
    }
  };

  const loadQuestions = async () => {
    try {
      const q = await apiGet("/api/questions");
      const raw = Array.isArray(q) ? q : (q?.items || q?.list || []);

      let idx = blocksIndex;
      if (!idx || !Object.keys(idx).length) {
        try {
          const bres = await apiGet("/api/blocks");
          const arr = Array.isArray(bres) ? bres : (bres?.items || bres?.list || []);
          idx = {};
          arr.forEach((b) => {
            idx[String(b._id)] = {
              topicId: b.topicId ? String(b.topicId) : null,
              blockNumber: b.blockNumber ?? null,
            };
          });
          setBlocksIndex(idx);
        } catch {}
      }

      const enriched = raw.map((q) => {
        const fromIdx = idx[String(q.blockId)] || {};
        const topicId =
          q.topicId || q.block?.topicId || fromIdx.topicId || null;
        const blockNumber =
          (Number.isInteger(q.blockNumber) ? q.blockNumber : null) ??
          (q.block && q.block.blockNumber != null ? q.block.blockNumber : null) ??
          (fromIdx.blockNumber != null ? fromIdx.blockNumber : null);

        const block =
          q.block ||
          (fromIdx.topicId || fromIdx.blockNumber != null
            ? { _id: q.blockId, topicId: fromIdx.topicId, blockNumber: fromIdx.blockNumber }
            : undefined);

        return { ...q, topicId, blockNumber, block };
      });

      setQuestions(enriched);
    } catch (err) {
      console.error("❌ Sorular çekilemedi:", err);
    }
  };

  // Sekme değişince uygun ilk konuyu seç
  useEffect(() => {
    const vis = visibleTopics;
    if (!vis.length) { setSelectedTopicId(null); return; }
    setSelectedTopicId((prev) => {
      const still = prev && vis.some((t) => String(t._id) === String(prev));
      return still ? prev : String(vis[0]._id);
    });
  }, [catFilter, visibleTopics]);

  // Seçilen konu değişince blokları getir
  useEffect(() => {
    if (!selectedTopicId) { setTopicBlocks([]); return; }
    (async () => {
      try {
        const blks = await apiGet(`/api/topics/${selectedTopicId}/blocks`);
        const arr = Array.isArray(blks) ? blks : (blks?.items || blks?.list || []);
        const sorted = arr.slice().sort((a, b) => {
          const an = a.blockNumber ?? 1e9;
          const bn = b.blockNumber ?? 1e9;
          return an - bn;
        });
        setTopicBlocks(sorted);
      } catch {
        setTopicBlocks([]);
      }
    })();
  }, [selectedTopicId]);

  // ---- Delete Topic ----
  const deleteTopic = async (topicId) => {
    if (!confirm("Bu mövzunu və bağlı blok/soruları silmək istəyirsiniz?")) return;
    try {
      await apiDelete(`/api/topics/${topicId}`);
      setTopics((prev) => prev.filter((t) => String(t._id) !== String(topicId)));
      if (String(selectedTopicId) === String(topicId)) {
        const vis = visibleTopics.filter((t) => String(t._id) !== String(topicId));
        setSelectedTopicId(vis[0]?._id ? String(vis[0]._id) : null);
      }
      const key = orderKey;
      const ids = JSON.parse(localStorage.getItem(key) || "[]").filter((id) => id !== String(topicId));
      localStorage.setItem(key, JSON.stringify(ids));
    } catch (e) {
      alert("Silinmədi: " + (e?.data?.message || e.message));
    }
  };

  // ---- Save Topic Name ----
  const saveTopicName = async () => {
    if (!editTopicId) return;
    const name = (editTopicName || "").trim();
    if (!name) return alert("Konu adı boş olmamalı");
    try {
      const data = await apiPatch(`/api/topics/${editTopicId}`, { name });
      setTopics((prev) =>
        prev.map((t) => (String(t._id) === String(editTopicId) ? { ...t, name: data.name } : t))
      );
      setEditTopicId(null);
      setEditTopicName("");
    } catch (e) {
      alert("Kaydedilemedi: " + (e?.data?.message || e.message));
    }
  };

  // ---- Delete Block ----
  const deleteBlockById = async (blockId) => {
    if (!confirm("Bu bloku silmək istərsiniz?")) return;
    try {
      await apiDelete(`/api/blocks/${blockId}`);
      // sağ panel tazele
      if (selectedTopicId) {
        const blks = await apiGet(`/api/topics/${selectedTopicId}/blocks`);
        const arr = Array.isArray(blks) ? blks : (blks?.items || blks?.list || []);
        const sorted = arr.slice().sort((a, b) => {
          const an = a.blockNumber ?? 1e9;
          const bn = b.blockNumber ?? 1e9;
          return an - bn;
        });
        setTopicBlocks(sorted);
      }
      // sorular & index
      await Promise.all([loadBlocksAll(), loadQuestions()]);
    } catch (e) {
      alert("Blok silinmədi: " + (e?.data?.message || e.message));
    }
  };

  // ---- Delete Question ----
  const deleteQuestion = async (id) => {
    if (!confirm("Bu sualı silmək istərsiniz?")) return;
    try {
      await apiDelete(`/api/questions/${id}`);
      setQuestions((qs) => qs.filter((x) => x._id !== id));
    } catch (e) {
      alert("Sual silinmədi: " + (e?.data?.message || e.message));
    }
  };

  // ---- Drag & Drop (kategori içi sıralama) ----
  const onDragEnd = (result) => {
    if (!result.destination) return;

    // Görünen topic ID'lerini sekme ve section gruplarına göre düzleştir
    const flattenedVisibleIds = [];
    visibleSections.forEach((sec) => {
      const secTopics = sortBySaved(
        visibleTopics.filter((t) => String(t.sectionId) === String(sec._id))
      );
      secTopics.forEach((t) => flattenedVisibleIds.push(String(t._id)));
    });

    const src = result.source.index;
    const dst = result.destination.index;

    const ids = flattenedVisibleIds.slice();
    const [moved] = ids.splice(src, 1);
    ids.splice(dst, 0, moved);

    // Aktif sekmeye göre doğru key'e yaz
    localStorage.setItem(orderKey, JSON.stringify(ids));
    setOrderNonce((n) => n + 1);
  };

  // ---- UI ----
  return (
    <div className="questions-page">
      <h2 style={{ fontSize: 20 }}>📚 Bölümler ve Konular</h2>

      {/* Sekmeler */}
      <div className="category-filter">
        <button
          className={`chip ${catFilter === "sayisal" ? "active" : ""}`}
          onClick={() => setCatFilter("sayisal")}
        >
          Sayısal
        </button>
        <button
          className={`chip ${catFilter === "geometri" ? "active" : ""}`}
          onClick={() => setCatFilter("geometri")}
        >
          Geometri
        </button>
      </div>

      {/* Sol: Bölüm → Konu listesi (drag-drop + edit/delete) */}
      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId="topics-droppable">
          {(provided) => (
            <div
              className="topics-container"
              ref={provided.innerRef}
              {...provided.droppableProps}
            >
              {(() => {
                let dndIndex = -1;
                return visibleSections.map((sec) => {
                  const secTopics = sortBySaved(
                    visibleTopics.filter((t) => String(t.sectionId) === String(sec._id))
                  );
                  if (!secTopics.length) return null;

                  return (
                    <div key={sec._id} className="section-group">
                      <div className="section-title">{sec.name}</div>
                      {secTopics.map((t) => {
                        const id = String(t._id);
                        const active = String(selectedTopicId) === id;
                        const index = ++dndIndex;
                        const isEditing = String(editTopicId) === id;
                        return (
                          <Draggable draggableId={`topic-${id}`} index={index} key={id}>
                            {(p) => (
                              <div
                                className="topic-button-wrapper"
                                ref={p.innerRef}
                                {...p.draggableProps}
                                {...p.dragHandleProps}
                              >
                                {!isEditing ? (
                                  <>
                                    <button
                                      className={`topic-button ${active ? "active" : ""}`}
                                      onClick={() =>
                                        setSelectedTopicId((prev) => (prev === id ? null : id))
                                      }
                                      title={t.name}
                                    >
                                      {t.name}
                                    </button>

                                    <div className="topic-actions">
                                      <button
                                        className="tiny-btn"
                                        title="Düzenle"
                                        onClick={() => {
                                          setEditTopicId(id);
                                          setEditTopicName(t.name);
                                        }}
                                      >
                                        ✏️
                                      </button>
                                      <button
                                        className="tiny-btn danger"
                                        title="Sil"
                                        onClick={() => deleteTopic(id)}
                                      >
                                        🗑️
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <div className="edit-row">
                                    <input
                                      className="edit-input"
                                      value={editTopicName}
                                      onChange={(e) => setEditTopicName(e.target.value)}
                                      autoFocus
                                    />
                                    <button className="tiny-btn success" onClick={saveTopicName} title="Kaydet">
                                      💾
                                    </button>
                                    <button
                                      className="tiny-btn"
                                      onClick={() => { setEditTopicId(null); setEditTopicName(""); }}
                                      title="Vazgeç"
                                    >
                                      ✖️
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </Draggable>
                        );
                      })}
                    </div>
                  );
                });
              })()}

              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>

      {/* Sağ: Seçili konunun blokları ve soruları */}
      {selectedTopicId && (
        <div>
          <h3 className="selected-topic-title">
            🧩 Mövzu:{" "}
            {visibleTopics.find((x) => String(x._id) === String(selectedTopicId))?.name || ""}
          </h3>

          {topicBlocks && topicBlocks.length ? (
            topicBlocks.map((b) => {
              const displayNumber = Number.isInteger(b.blockNumber)
                ? b.blockNumber === 0 ? 1 : b.blockNumber
                : null;
              const title = displayNumber ? `Blok ${displayNumber}` : (b.title || "Blok");

              const blockQuestions = filtered.filter(
                (q) => String(q.blockId) === String(b._id) || String(q.block?._id) === String(b._id)
              );

              return (
                <div className="block-card" key={b._id}>
                  <h4>
                    {title}
                    <button className="delete-block-btn" onClick={() => deleteBlockById(b._id)}>
                      ❌
                    </button>
                  </h4>

                  {blockQuestions.length ? (
                    <div className="questions-grid">
                      {blockQuestions.slice(0, 2).map((q) => (
                        <div
                          key={q._id}
                          className={`question-card ${isExample(q) ? "example-bg" : "homework-bg"}`}
                        >
                          <h5>{isExample(q) ? "✨ Örnek Sual" : "📝 Ev Tapşırığı"}</h5>
                          <p><strong>Çətinlik:</strong> {q.difficulty}</p>
                          <p><strong>Kateqoriya:</strong> {q.category}</p>
                          <p><strong>Sual qrupu:</strong> {groupLabel(q)}</p>

                          <div>
                            <p><strong>Sual şəkli:</strong></p>
                            <img
                              src={questionImage(q)}
                              alt="Sual"
                              className="question-img"
                              onClick={() => setSelectedImage(questionImage(q))}
                            />
                          </div>

                          {answerImage(q) && (
                            <div>
                              <p><strong>Cavab şəkli (Doğru cavab):</strong></p>
                              <img
                                src={answerImage(q)}
                                alt="Doğru cavab"
                                className="answer-img small"
                                onClick={() => setSelectedImage(answerImage(q))}
                              />
                            </div>
                          )}

                          {isExample(q) && (
                            <div className="variant-container">
                              {["A", "B", "C", "D", "E"].map((k) => {
                                const url = variantImage(q, k);
                                return url ? (
                                  <div key={k}>
                                    <p>Variant {k}:</p>
                                    <img
                                      src={url}
                                      alt={`Variant ${k}`}
                                      className="variant-img"
                                      onClick={() => setSelectedImage(url)}
                                    />
                                  </div>
                                ) : null;
                              })}
                            </div>
                          )}

                          <button className="delete-question-btn" onClick={() => deleteQuestion(q._id)}>
                            ❌ Sualı Sil
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ paddingTop: 8, color: "#6b7280", fontSize: 13 }}>
                      Bu blokda sual yoxdur
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            (() => {
              const groups = makeGroupsFromFiltered(filtered);
              if (!groups.length) {
                return (
                  <div className="block-card">
                    <h4>Bloklar</h4>
                    <div style={{ paddingTop: 8, color: "#6b7280", fontSize: 13 }}>
                      Bu mövzu üçün heç məlumat tapılmadı
                    </div>
                  </div>
                );
              }
              return groups.map((grp) => (
                <div className="block-card" key={grp.key}>
                  <h4>{grp.title}</h4>
                  <div className="questions-grid">
                    {grp.items.slice(0, 2).map((q) => (
                      <div key={q._id} className={`question-card ${isExample(q) ? "example-bg" : "homework-bg"}`}>
                        <h5>{isExample(q) ? "✨ Örnek Sual" : "📝 Ev Tapşırığı"}</h5>
                        <p><strong>Çətinlik:</strong> {q.difficulty}</p>
                        <p><strong>Kateqoriya:</strong> {q.category}</p>
                        <p><strong>Sual qrupu:</strong> {groupLabel(q)}</p>
                        <div>
                          <p><strong>Sual şəkli:</strong></p>
                          <img
                            src={questionImage(q)}
                            alt="Sual"
                            className="question-img"
                            onClick={() => setSelectedImage(questionImage(q))}
                          />
                        </div>
                        {answerImage(q) && (
                          <div>
                            <p><strong>Cavab şəkli (Doğru cavab):</strong></p>
                            <img
                              src={answerImage(q)}
                              alt="Doğru cavab"
                              className="answer-img small"
                              onClick={() => setSelectedImage(answerImage(q))}
                            />
                          </div>
                        )}
                        {isExample(q) && (
                          <div className="variant-container">
                            {["A", "B", "C", "D", "E"].map((k) => {
                              const url = variantImage(q, k);
                              return url ? (
                                <div key={k}>
                                  <p>Variant {k}:</p>
                                  <img
                                    src={url}
                                    alt={`Variant ${k}`}
                                    className="variant-img"
                                    onClick={() => setSelectedImage(url)}
                                  />
                                </div>
                              ) : null;
                            })}
                          </div>
                        )}
                        <button className="delete-question-btn" onClick={() => deleteQuestion(q._id)}>
                          ❌ Sualı Sil
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ));
            })()
          )}
        </div>
      )}

      {selectedImage && (
        <div className="image-modal" onClick={() => setSelectedImage(null)}>
          <img src={selectedImage} alt="Böyük Şəkil" className="modal-img" />
        </div>
      )}
    </div>
  );
}

export default QuestionsList;
