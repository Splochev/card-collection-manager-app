import { GlobalStyles } from '@mui/material';
import type { IDeck } from '@card-collection-manager-app/shared';
import { CARD_IMG_PLACEHOLDER, isExtraDeckCard, totalCount } from './deckUtils';

const GOLD = '#e2c16b';
const GOLD_DARK = '#8d6d1f';

/** Rotation and offset of each card in the fan, left to right. */
const FAN = [
  { rotate: -20, x: -44, y: 11 },
  { rotate: -10, x: -22, y: 2.5 },
  { rotate: 0, x: 0, y: 0 },
  { rotate: 10, x: 22, y: 2.5 },
  { rotate: 20, x: 44, y: 11 },
];

/**
 * Print-only styles for the cover page. A4 with 8 mm margins leaves
 * 194 × 281 mm; the cover fills that and forces a page break after it.
 */
const COVER_STYLES = (
  <GlobalStyles
    styles={{
      '.print-cover': {
        position: 'relative',
        width: '194mm',
        height: '281mm',
        margin: '0 auto',
        overflow: 'hidden',
        breakAfter: 'page',
        pageBreakAfter: 'always',
        background:
          'radial-gradient(ellipse at 50% 32%, #3b2a52 0%, #1d1526 45%, #0b090f 100%)',
        color: '#f4e7cf',
        fontFamily: 'Georgia, "Times New Roman", serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      },
      // Double gold frame.
      '.print-cover::before, .print-cover::after': {
        content: '""',
        position: 'absolute',
        pointerEvents: 'none',
      },
      '.print-cover::before': {
        inset: '6mm',
        border: `0.6mm solid ${GOLD}`,
      },
      '.print-cover::after': {
        inset: '8mm',
        border: `0.25mm solid ${GOLD_DARK}`,
      },
      '.cover-corner': {
        position: 'absolute',
        width: '5mm',
        height: '5mm',
        background: GOLD,
        transform: 'rotate(45deg)',
      },
      '.cover-eyebrow': {
        marginTop: '22mm',
        display: 'flex',
        alignItems: 'center',
        gap: '4mm',
        fontSize: '10pt',
        letterSpacing: '1.2mm',
        textTransform: 'uppercase',
        color: GOLD,
      },
      '.cover-eyebrow-line': {
        width: '28mm',
        height: '0.3mm',
        background: `linear-gradient(90deg, transparent, ${GOLD})`,
      },
      '.cover-eyebrow-line.right': {
        background: `linear-gradient(90deg, ${GOLD}, transparent)`,
      },
      '.cover-fan': {
        position: 'relative',
        width: '170mm',
        height: '88mm',
        marginTop: '9mm',
      },
      '.cover-fan img': {
        position: 'absolute',
        left: '50%',
        top: '4mm',
        width: '46mm',
        height: '67mm',
        marginLeft: '-23mm',
        objectFit: 'cover',
        borderRadius: '1.5mm',
        border: `0.4mm solid ${GOLD_DARK}`,
        boxShadow: '0 2mm 5mm rgba(0, 0, 0, 0.7)',
        transformOrigin: '50% 120%',
      },
      '.cover-glow': {
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: '120mm',
        height: '70mm',
        transform: 'translate(-50%, -50%)',
        background:
          'radial-gradient(ellipse, rgba(226, 193, 107, 0.35) 0%, transparent 70%)',
      },
      '.cover-title': {
        marginTop: '6mm',
        padding: '0 18mm',
        textAlign: 'center',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.8mm',
        lineHeight: 1.1,
        color: GOLD,
        textShadow: '0 0.6mm 0 #5b4413, 0 0 4mm rgba(226, 193, 107, 0.45)',
      },
      '.cover-divider': {
        display: 'flex',
        alignItems: 'center',
        gap: '3mm',
        margin: '5mm 0',
        color: GOLD,
        fontSize: '9pt',
      },
      '.cover-divider span': {
        width: '40mm',
        height: '0.3mm',
        background: GOLD_DARK,
      },
      '.cover-stats': {
        display: 'flex',
        gap: '4mm',
      },
      '.cover-stat': {
        minWidth: '30mm',
        padding: '2mm 4mm',
        border: `0.3mm solid ${GOLD_DARK}`,
        borderRadius: '1.5mm',
        background: 'rgba(0, 0, 0, 0.35)',
        textAlign: 'center',
      },
      '.cover-stat b': {
        display: 'block',
        fontSize: '18pt',
        color: GOLD,
        lineHeight: 1.1,
      },
      '.cover-stat small': {
        fontSize: '8pt',
        letterSpacing: '0.5mm',
        textTransform: 'uppercase',
        color: '#c7b9a1',
      },
      '.cover-contents': {
        width: '150mm',
        marginTop: '8mm',
        padding: '4mm 6mm',
        background: 'rgba(0, 0, 0, 0.35)',
        border: `0.25mm solid rgba(226, 193, 107, 0.35)`,
        borderRadius: '1.5mm',
        flex: '0 1 auto',
        minHeight: 0,
        overflow: 'hidden',
      },
      '.cover-contents h2': {
        margin: '0 0 2.5mm',
        fontSize: '9pt',
        fontWeight: 400,
        letterSpacing: '1mm',
        textTransform: 'uppercase',
        textAlign: 'center',
        color: GOLD,
      },
      '.cover-contents ol': {
        margin: 0,
        padding: 0,
        listStyle: 'none',
        columnGap: '8mm',
        fontFamily: 'Arial, sans-serif',
        lineHeight: 1.45,
      },
      '.cover-contents li': {
        breakInside: 'avoid',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
      '.cover-contents li b': {
        display: 'inline-block',
        minWidth: '7mm',
        color: GOLD,
      },
      '.cover-contents .extra': { color: '#c7b9a1', fontStyle: 'italic' },
      '.cover-footer': {
        marginTop: 'auto',
        marginBottom: '13mm',
        paddingTop: '4mm',
        textAlign: 'center',
        fontSize: '8pt',
        fontStyle: 'italic',
        letterSpacing: '0.3mm',
        color: '#c7b9a1',
      },
    }}
  />
);

/**
 * First page of the printout: deck name, a fan of its key cards, counts
 * and a table of contents, for the front of the folder.
 */
const DeckPrintCover = ({ deck }: { deck: IDeck }) => {
  const main = deck.cards.filter((c) => !isExtraDeckCard(c));
  const extra = deck.cards.filter(isExtraDeckCard);

  // The cards with the most copies make the fan; ties keep deck order.
  const fanCards = [...deck.cards]
    .filter((c) => c.imageUrl)
    .sort((a, b) => b.count - a.count)
    .slice(0, FAN.length);
  const fanSlots =
    fanCards.length >= FAN.length
      ? FAN
      : FAN.slice(
          Math.floor((FAN.length - fanCards.length) / 2),
        ).slice(0, fanCards.length);

  const titleSize =
    deck.name.length > 28 ? '24pt' : deck.name.length > 16 ? '32pt' : '42pt';

  const unique = deck.cards.length;
  const contentsFont = unique > 45 ? '7pt' : unique > 24 ? '8pt' : '9.5pt';
  const contentsColumns = unique > 45 ? 3 : unique > 8 ? 2 : 1;

  const printedOn = new Date().toLocaleDateString('bg-BG', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <section className="print-cover">
      {COVER_STYLES}
      {[
        { top: '3.5mm', left: '3.5mm' },
        { top: '3.5mm', right: '3.5mm' },
        { bottom: '3.5mm', left: '3.5mm' },
        { bottom: '3.5mm', right: '3.5mm' },
      ].map((pos, i) => (
        <span key={i} className="cover-corner" style={pos} />
      ))}

      <div className="cover-eyebrow">
        <span className="cover-eyebrow-line" />
        Тесте
        <span className="cover-eyebrow-line right" />
      </div>

      <div className="cover-fan">
        <div className="cover-glow" />
        {fanCards.map((card, i) => {
          const slot = fanSlots[i];
          return (
            <img
              key={card.cardId}
              src={card.imageUrl || CARD_IMG_PLACEHOLDER}
              alt={card.name}
              style={{
                transform: `translate(${slot.x}mm, ${slot.y}mm) rotate(${slot.rotate}deg)`,
                zIndex: 30 - Math.abs(slot.rotate),
              }}
            />
          );
        })}
      </div>

      <h1 className="cover-title" style={{ fontSize: titleSize }}>
        {deck.name}
      </h1>

      <div className="cover-divider">
        <span />◆<span />
      </div>

      <div className="cover-stats">
        <div className="cover-stat">
          <b>{totalCount(deck.cards)}</b>
          <small>карти</small>
        </div>
        <div className="cover-stat">
          <b>{totalCount(main)}</b>
          <small>Main Deck</small>
        </div>
        {extra.length > 0 && (
          <div className="cover-stat">
            <b>{totalCount(extra)}</b>
            <small>Extra Deck</small>
          </div>
        )}
      </div>

      <div className="cover-contents">
        <h2>Съдържание</h2>
        <ol style={{ columns: contentsColumns, fontSize: contentsFont }}>
          {main.map((card) => (
            <li key={card.cardId}>
              <b>{card.count}×</b> {card.name}
            </li>
          ))}
          {extra.map((card) => (
            <li key={card.cardId} className="extra">
              <b>{card.count}×</b> {card.name} (Extra)
            </li>
          ))}
        </ol>
      </div>

      <div className="cover-footer">
        Текстът на картите е преведен на български · {printedOn}
      </div>
    </section>
  );
};

export default DeckPrintCover;
