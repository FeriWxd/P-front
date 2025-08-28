// src/admin/StatusHistory.jsx
import React, { useEffect, useState } from "react";
import { apiGet } from "../utils/api";
import "../style/StatusModal.css";

const StatusHistoryModal = ({ student, onClose }) => {
  const [history, setHistory] = useState([]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await apiGet(`/api/status/${student._id}`);
        if (mounted) setHistory(res || []);
      } catch (err) {
        console.error("Status tarixçəsi alına bilmədi ❌", err);
        if (mounted) setHistory([]);
      }
    })();
    return () => { mounted = false; };
  }, [student._id]);

  return (
    <div className="modal-overlay">
      <div className="modal-content">
        <h3>
          Status Tarixçəsi – {student.firstName} {student.lastName}
        </h3>

        {!(history && history.length) ? (
          <p>Bu şagird üçün status tapılmadı.</p>
        ) : (
          <ul>
            {history.map((entry) => (
              <li key={entry._id}>
                <strong>{entry.date}:</strong>
                <ul>
                  {entry.defteriDuzensiz && <li>📝 Dəftəri düzənsizdir</li>}
                  {entry.dersiDeftereYazmadi && <li>📕 Dərsi dəftərə yazmadı</li>}
                  {entry.gecikti && <li>⏰ Gecikdi</li>}
                  {entry.derseGelmedi && <li>🚫 Dərsə gəlmədi</li>}
                  {entry.basarili && <li>⭐ Dərsdə uğurlu oldu</li>}
                </ul>
              </li>
            ))}
          </ul>
        )}

        <div className="modal-actions">
          <button onClick={onClose}>Bağla</button>
        </div>
      </div>
    </div>
  );
};

export default StatusHistoryModal;
