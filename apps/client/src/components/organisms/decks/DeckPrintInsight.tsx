import { Fragment, type ReactNode } from 'react';
import { GlobalStyles } from '@mui/material';
import type { IDeck } from '@card-collection-manager-app/shared';
import { CARD_IMG_PLACEHOLDER } from './deckUtils';

const PURPLE = '#3b2a52';
const GOLD = '#b8922f';
const GOLD_LIGHT = '#f6efdc';

/**
 * Print-only styles for the analysis pages. White paper with the cover's
 * purple and gold as accents, so it stays readable and light on ink.
 */
const INSIGHT_STYLES = (
  <GlobalStyles
    styles={{
      '.print-insight': {
        width: '194mm',
        margin: '0 auto',
        breakAfter: 'page',
        pageBreakAfter: 'always',
        color: '#1d1526',
        fontFamily: 'Arial, sans-serif',
        fontSize: '9pt',
        lineHeight: 1.4,
      },
      '.pi-header': {
        padding: '5mm 6mm',
        borderLeft: `1.5mm solid ${GOLD}`,
        background: GOLD_LIGHT,
        marginBottom: '5mm',
      },
      '.pi-eyebrow': {
        fontSize: '7.5pt',
        letterSpacing: '0.6mm',
        textTransform: 'uppercase',
        color: GOLD,
        fontWeight: 700,
      },
      '.pi-style': {
        margin: '1mm 0 2mm',
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: '17pt',
        lineHeight: 1.15,
        color: PURPLE,
      },
      '.pi-summary': { margin: 0, fontSize: '9.5pt' },
      '.pi-section': { marginBottom: '5mm' },
      '.pi-section h2': {
        display: 'flex',
        alignItems: 'center',
        gap: '2.5mm',
        margin: '0 0 2.5mm',
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: '12pt',
        color: PURPLE,
        breakAfter: 'avoid',
      },
      '.pi-section h2::after': {
        content: '""',
        flex: 1,
        height: '0.3mm',
        background: `linear-gradient(90deg, ${GOLD}, transparent)`,
      },
      '.pi-keycards': {
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '3mm 5mm',
      },
      '.pi-keycard': {
        display: 'flex',
        gap: '3mm',
        alignItems: 'flex-start',
        breakInside: 'avoid',
      },
      '.pi-keycard img': {
        width: '15mm',
        height: '22mm',
        objectFit: 'cover',
        borderRadius: '0.8mm',
        flexShrink: 0,
      },
      '.pi-keycard-name': { display: 'block', color: PURPLE },
      '.pi-box': {
        padding: '3mm 4mm',
        border: `0.25mm solid ${GOLD}`,
        borderRadius: '1.5mm',
        marginBottom: '3mm',
        breakInside: 'avoid',
      },
      '.pi-box-title': {
        fontWeight: 700,
        fontSize: '10pt',
        color: PURPLE,
        marginBottom: '1mm',
      },
      '.pi-cards': {
        fontSize: '8pt',
        color: GOLD,
        fontWeight: 700,
        marginBottom: '1.5mm',
      },
      '.pi-box ol, .pi-list': { margin: 0, paddingLeft: '5mm' },
      '.pi-box li, .pi-list li': { marginBottom: '0.8mm' },
      '.pi-interaction': {
        padding: '1.5mm 0 1.5mm 3mm',
        borderLeft: `0.6mm solid ${GOLD}`,
        marginBottom: '2mm',
        breakInside: 'avoid',
      },
      '.pi-columns': {
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '6mm',
      },
      '.print-insight b.pi-name': { color: PURPLE },
    }}
  />
);

/** Bolds card names, which the analysis writes in double quotes. */
function withCardNames(text: string): ReactNode {
  return text.split(/("[^"]+")/g).map((part, i) =>
    /^"[^"]+"$/.test(part) ? (
      <b key={i} className="pi-name">
        {part.slice(1, -1)}
      </b>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/**
 * The deck analysis as printed pages, placed after the cover and before
 * the cards. Renders nothing when the deck has not been analyzed.
 */
const DeckPrintInsight = ({ deck }: { deck: IDeck }) => {
  const insight = deck.insight;
  if (!insight) return null;

  const cardsByName = new Map(deck.cards.map((card) => [card.name, card]));

  return (
    <section className="print-insight">
      {INSIGHT_STYLES}

      <div className="pi-header">
        <div className="pi-eyebrow">Стратегия · {deck.name}</div>
        <h1 className="pi-style">{insight.style}</h1>
        <p className="pi-summary">{withCardNames(insight.summary)}</p>
      </div>

      {insight.keyCards.length > 0 && (
        <div className="pi-section">
          <h2>Ключови карти</h2>
          <div className="pi-keycards">
            {insight.keyCards.map((keyCard) => {
              const card = cardsByName.get(keyCard.name);
              return (
                <div className="pi-keycard" key={keyCard.name}>
                  <img
                    src={card?.imageUrl || CARD_IMG_PLACEHOLDER}
                    alt={keyCard.name}
                  />
                  <div>
                    <b className="pi-keycard-name">
                      {keyCard.name}
                      {card && card.count > 1 ? ` ×${card.count}` : ''}
                    </b>
                    {withCardNames(keyCard.role)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {insight.combos.length > 0 && (
        <div className="pi-section">
          <h2>Комбота</h2>
          {insight.combos.map((combo, i) => (
            <div className="pi-box" key={i}>
              <div className="pi-box-title">{combo.title}</div>
              {combo.cards.length > 0 && (
                <div className="pi-cards">{combo.cards.join(' · ')}</div>
              )}
              <ol>
                {combo.steps.map((step, j) => (
                  <li key={j}>{withCardNames(step)}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      {insight.interactions.length > 0 && (
        <div className="pi-section">
          <h2>Карти, които си помагат</h2>
          {insight.interactions.map((item, i) => (
            <div className="pi-interaction" key={i}>
              {item.cards.length > 0 && (
                <div className="pi-cards">{item.cards.join(' + ')}</div>
              )}
              {withCardNames(item.explanation)}
            </div>
          ))}
        </div>
      )}

      <div className="pi-columns">
        <div className="pi-section">
          <h2>Слабости</h2>
          <ul className="pi-list">
            {insight.weaknesses.map((item, i) => (
              <li key={i}>{withCardNames(item)}</li>
            ))}
          </ul>
        </div>
        <div className="pi-section">
          <h2>Съвети</h2>
          <ul className="pi-list">
            {insight.tips.map((item, i) => (
              <li key={i}>{withCardNames(item)}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};

export default DeckPrintInsight;
