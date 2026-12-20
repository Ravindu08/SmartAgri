import { useState } from 'react';
import useDialogDismiss from '../../hooks/useDialogDismiss';
import { SOIL_DRAINAGE_LABELS, SOIL_GUIDE_ROWS, getSoilLabel } from '../../data/cropData';
import { SOIL_MODAL_T } from './messages';

// ── Soil Guide Modal ──────────────────────────────────────────────
export default function SoilGuideModal({ lang, onClose }) {
  useDialogDismiss(true, onClose);
  const [search, setSearch] = useState('');
  const mt = SOIL_MODAL_T[lang] || SOIL_MODAL_T.en;
  const filtered = search.trim()
    ? SOIL_GUIDE_ROWS.filter((r) =>
        (r.type + ' ' + getSoilLabel(r.type, lang)).toLowerCase().includes(search.toLowerCase()),
      )
    : SOIL_GUIDE_ROWS;

  return (
    <div className="soil-overlay" onClick={onClose}>
      <div className="soil-modal soil-modal--wide" onClick={(e) => e.stopPropagation()}>
        <div className="soil-modal-hdr">
          <div className="soil-modal-title">{mt.title}</div>
          <button className="soil-modal-close" onClick={onClose}>
            {mt.close}
          </button>
        </div>
        <p className="soil-modal-intro">{mt.intro}</p>
        <div className="soil-test-tip">
          <strong>{mt.testTip}:</strong> {mt.testDesc}
        </div>
        <input
          className="soil-modal-search"
          type="text"
          placeholder={lang === 'si' ? 'හොයන්න…' : lang === 'ta' ? 'தேடுங்கள்…' : 'Search soil type…'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="soil-cards-list">
          {filtered.map((row) => (
            <div key={row.type} className="soil-info-card">
              <div className="soil-info-card__header">
                <span className="soil-info-card__name">{getSoilLabel(row.type, lang)}</span>
                <span className="soil-info-card__drainage">
                  {mt.colDrainage}:{' '}
                  <strong>
                    {(SOIL_DRAINAGE_LABELS[lang] || {})[row.drainage] || row.drainage}
                  </strong>
                </span>
              </div>
              <div className="soil-info-card__meta">
                <div>
                  <span className="soil-meta-label">{mt.colColour}:</span>{' '}
                  {row['colour_' + lang] || row.colour}
                </div>
                <div>
                  <span className="soil-meta-label">{mt.colTexture}:</span>{' '}
                  {row['texture_' + lang] || row.texture}
                </div>
              </div>
              {(row.identify_en || row.identify_si || row.identify_ta) && (
                <div className="soil-info-card__identify">
                  <span className="soil-identify-label">{mt.colIdentify}:</span>
                  <p>
                    {lang === 'si' && row.identify_si
                      ? row.identify_si
                      : lang === 'ta' && row.identify_ta
                        ? row.identify_ta
                        : row.identify_en}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
