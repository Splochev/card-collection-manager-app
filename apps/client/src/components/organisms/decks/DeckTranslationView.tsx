import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  GlobalStyles,
  IconButton,
  LinearProgress,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import PrintIcon from '@mui/icons-material/Print';
import EditIcon from '@mui/icons-material/Edit';
import VisibilityIcon from '@mui/icons-material/Visibility';
import RefreshIcon from '@mui/icons-material/Refresh';
import { toast } from 'react-toastify';
import type { IDeck, IDeckCard } from '@card-collection-manager-app/shared';
import { useDecksManager } from '../../../contexts/SDKContext';
import { useConfirm } from '../../../hooks/useConfirm';
import { t } from '../../../constants';
import { CARD_IMG_PLACEHOLDER, errorMessage } from './deckUtils';
import DeckPrintCover from './DeckPrintCover';
import DeckPrintInsight from './DeckPrintInsight';

const SAVE_DELAY_MS = 800;

const STYLES = {
  wrapper: { px: { xs: 1.5, sm: 2 }, pb: 4 },
  controls: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 1,
    mb: 2,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
    gap: 2,
  },
  item: {
    p: 1.5,
    display: 'flex',
    flexDirection: 'column',
    gap: 1.25,
    border: 1,
    borderColor: 'divider',
  },
  imageWrapper: {
    position: 'relative',
    borderRadius: 1,
    overflow: 'hidden',
    backgroundColor: 'action.hover',
  },
  img: {
    width: '100%',
    maxHeight: 380,
    objectFit: 'contain',
    display: 'block',
  },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '100%',
    overflow: 'auto',
    p: '8px 10px 12px',
    color: '#fff',
    fontSize: 13,
    lineHeight: 1.3,
    whiteSpace: 'pre-wrap',
    background: 'rgba(0, 0, 0, 0.7)',
  },
  itemHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 1,
    minWidth: 0,
  },
  itemName: {
    flex: 1,
    fontWeight: 600,
    fontSize: '0.875rem',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
};

/**
 * Print layout: real card size (59 × 86 mm), nine cards per A4 page, with
 * the translation printed over the English text box. Rendered into <body>
 * so the app shell can be hidden while printing.
 */
const PRINT_STYLES = (
  <GlobalStyles
    styles={{
      '@media screen': { '#deck-print-area': { display: 'none' } },
      '@media print': {
        '@page': { size: 'A4', margin: '8mm' },
        '#root, .MuiDialog-root, .Toastify': { display: 'none !important' },
        body: { background: '#fff !important' },
        '#deck-print-area': { display: 'block' },
        '.print-cards': {
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 59mm)',
          gap: '2mm',
          justifyContent: 'center',
        },
        '#deck-print-area *': {
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        },
        '.print-card': {
          position: 'relative',
          width: '59mm',
          height: '86mm',
          overflow: 'hidden',
          breakInside: 'avoid',
        },
        '.print-card img': {
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: 'block',
        },
        '.print-card-text': {
          position: 'absolute',
          left: '3.5mm',
          right: '3.5mm',
          bottom: '3.5mm',
          minHeight: '19mm',
          maxHeight: '78mm',
          overflow: 'hidden',
          padding: '1mm 1.2mm',
          background: 'rgba(255, 253, 245, 0.96)',
          color: '#000',
          border: '0.2mm solid #777',
          fontFamily: 'Arial, sans-serif',
          fontSize: '6.6pt',
          lineHeight: 1.18,
          whiteSpace: 'pre-wrap',
        },
      },
    }}
  />
);

type Props = {
  deck: IDeck;
  /** Unique cards to show (already filtered by search). */
  cards: IDeckCard[];
  onDeckChange: (deck: IDeck) => void;
};

const hasText = (card: IDeckCard) =>
  !!(card.desc || card.pend_desc || card.monster_desc);

const DeckTranslationView = ({ deck, cards, onDeckChange }: Props) => {
  const decksManager = useDecksManager();
  const { confirm } = useConfirm();

  const [isEditMode, setIsEditMode] = useState(true);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState<Record<number, boolean>>({});
  const [translatingIds, setTranslatingIds] = useState<number[]>([]);
  const [translateError, setTranslateError] = useState<string | null>(null);

  const saveTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const autoTranslatedDeck = useRef<number | null>(null);
  // Latest deck, for callbacks that finish after the deck has changed.
  const deckRef = useRef(deck);
  deckRef.current = deck;

  const missing = deck.cards.filter((c) => !c.translation && hasText(c));
  const isTranslating = translatingIds.length > 0;

  const textOf = (card: IDeckCard) => drafts[card.cardId] ?? card.translation ?? '';

  const translate = useCallback(
    async (cardIds: number[], overwrite: boolean) => {
      if (!cardIds.length) return;
      setTranslateError(null);
      setTranslatingIds((prev) => [...prev, ...cardIds]);
      try {
        const updated = await decksManager.translateDeck(deck.id, {
          cardIds,
          overwrite,
        });
        // Keep counts/edits made while the AI was working; take new translations.
        const translations = new Map(
          updated.cards.map((c) => [c.cardId, c] as const),
        );
        onDeckChange({
          ...deckRef.current,
          cards: deckRef.current.cards.map((c) => {
            const fresh = translations.get(c.cardId);
            return fresh && cardIds.includes(c.cardId)
              ? {
                  ...c,
                  translation: fresh.translation,
                  translationIsAi: fresh.translationIsAi,
                }
              : c;
          }),
        });
        setDrafts((prev) => {
          const next = { ...prev };
          cardIds.forEach((id) => delete next[id]);
          return next;
        });
      } catch (error) {
        const message = errorMessage(error, 'AI translation failed');
        setTranslateError(message);
        toast.error(message);
      } finally {
        setTranslatingIds((prev) => prev.filter((id) => !cardIds.includes(id)));
      }
    },
    [decksManager, deck.id, onDeckChange],
  );

  // The first time the translate view opens, let the AI fill in every
  // card that has no translation yet.
  useEffect(() => {
    if (autoTranslatedDeck.current === deck.id) return;
    autoTranslatedDeck.current = deck.id;
    const ids = deck.cards
      .filter((c) => !c.translation && hasText(c))
      .map((c) => c.cardId);
    translate(ids, false);
  }, [deck.id, deck.cards, translate]);

  const saveNow = useCallback(
    async (cardId: number, text: string) => {
      clearTimeout(saveTimers.current[cardId]);
      delete saveTimers.current[cardId];
      setSaving((prev) => ({ ...prev, [cardId]: true }));
      try {
        await decksManager.saveTranslation(cardId, text);
        onDeckChange({
          ...deckRef.current,
          cards: deckRef.current.cards.map((c) =>
            c.cardId === cardId
              ? { ...c, translation: text.trim() ? text : null, translationIsAi: false }
              : c,
          ),
        });
        setDrafts((prev) => {
          if (prev[cardId] !== text) return prev;
          const next = { ...prev };
          delete next[cardId];
          return next;
        });
      } catch (error) {
        toast.error(errorMessage(error, 'Could not save translation'));
      } finally {
        setSaving((prev) => ({ ...prev, [cardId]: false }));
      }
    },
    [decksManager, onDeckChange],
  );

  const handleTextChange = (cardId: number, text: string) => {
    setDrafts((prev) => ({ ...prev, [cardId]: text }));
    clearTimeout(saveTimers.current[cardId]);
    saveTimers.current[cardId] = setTimeout(
      () => saveNow(cardId, text),
      SAVE_DELAY_MS,
    );
  };

  // Save anything still pending when leaving the view.
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  useEffect(
    () => () => {
      Object.keys(saveTimers.current).forEach((id) => {
        const cardId = Number(id);
        clearTimeout(saveTimers.current[cardId]);
        const text = draftsRef.current[cardId];
        if (text !== undefined) decksManager.saveTranslation(cardId, text);
      });
    },
    [decksManager],
  );

  const handleRetranslateAll = async () => {
    const translatable = deck.cards.filter(hasText);
    const edited = translatable.filter(
      (c) => textOf(c) && !c.translationIsAi,
    );

    const confirmed = await confirm({
      title: 'Translate the whole deck again',
      message: `Ask the AI for a new translation of all ${translatable.length} cards?`,
      variant: 'warning',
      confirmText: 'Translate all',
    });
    if (!confirmed) return;

    // Edited cards are kept unless the user explicitly says to replace them.
    let keep = new Set<number>();
    if (edited.length) {
      const replaceEdited = await confirm({
        title: 'Cards you edited',
        message: `${edited.length} card(s) have text you edited yourself: ${edited
          .map((c) => c.name)
          .join(', ')}. Replace them with new AI translations too?`,
        variant: 'warning',
        confirmText: 'Replace them too',
        cancelText: 'Keep my edits',
      });
      if (!replaceEdited) keep = new Set(edited.map((c) => c.cardId));
    }

    const ids = translatable
      .map((c) => c.cardId)
      .filter((id) => !keep.has(id));
    ids.forEach((id) => {
      clearTimeout(saveTimers.current[id]);
      delete saveTimers.current[id];
    });
    translate(ids, true);
  };

  const handleRetranslate = async (card: IDeckCard) => {
    if (textOf(card) && !card.translationIsAi) {
      const confirmed = await confirm({
        title: 'Translate again with AI',
        message: `Replace your own text for "${card.name}" with a new AI translation?`,
        variant: 'warning',
        confirmText: 'Replace',
      });
      if (!confirmed) return;
    }
    clearTimeout(saveTimers.current[card.cardId]);
    delete saveTimers.current[card.cardId];
    translate([card.cardId], true);
  };

  const handlePrint = async () => {
    // Flush pending edits so the printout has the latest text.
    await Promise.all(
      Object.keys(saveTimers.current).map((id) =>
        saveNow(Number(id), drafts[Number(id)] ?? ''),
      ),
    );
    window.print();
  };

  return (
    <Box sx={STYLES.wrapper}>
      {PRINT_STYLES}

      <Box sx={STYLES.controls}>
        <Button
          size="small"
          variant="contained"
          startIcon={
            isTranslating ? <CircularProgress size={16} /> : <AutoAwesomeIcon />
          }
          disabled={isTranslating || missing.length === 0}
          onClick={() => translate(missing.map((c) => c.cardId), false)}
        >
          {missing.length
            ? `Translate ${missing.length} with AI`
            : 'All cards translated'}
        </Button>
        <Button
          size="small"
          variant="outlined"
          startIcon={<RefreshIcon />}
          disabled={isTranslating || !deck.cards.some(hasText)}
          onClick={handleRetranslateAll}
        >
          Translate all again
        </Button>
        <Box sx={{ flex: 1 }} />
        <Button
          size="small"
          variant="outlined"
          startIcon={isEditMode ? <VisibilityIcon /> : <EditIcon />}
          onClick={() => setIsEditMode((v) => !v)}
        >
          {isEditMode ? 'Preview' : 'Edit'}
        </Button>
        <Button
          size="small"
          variant="contained"
          startIcon={<PrintIcon />}
          onClick={handlePrint}
          disabled={isTranslating}
        >
          Print
        </Button>
      </Box>

      {isTranslating && (
        <Alert severity="info" icon={<AutoAwesomeIcon />} sx={{ mb: 2 }}>
          AI is translating {translatingIds.length} card(s) to Bulgarian. This
          can take a minute.
          <LinearProgress sx={{ mt: 1 }} />
        </Alert>
      )}
      {translateError && !isTranslating && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {translateError}
        </Alert>
      )}

      <Box sx={STYLES.grid}>
        {cards.map((card) => {
          const text = textOf(card);
          const busy = translatingIds.includes(card.cardId);
          return (
            <Paper key={card.cardId} sx={STYLES.item} elevation={2}>
              <Box sx={STYLES.imageWrapper}>
                <Box
                  component="img"
                  src={card.imageUrl || CARD_IMG_PLACEHOLDER}
                  alt={card.name}
                  loading="lazy"
                  sx={STYLES.img}
                />
                {!isEditMode && text && <Box sx={STYLES.overlay}>{text}</Box>}
              </Box>

              <Box sx={STYLES.itemHeader}>
                <Typography sx={STYLES.itemName} title={card.name}>
                  {card.name}
                </Typography>
                {saving[card.cardId] && <CircularProgress size={14} />}
                {card.translation && (
                  <Chip
                    size="small"
                    variant="outlined"
                    color={card.translationIsAi ? 'secondary' : 'primary'}
                    label={card.translationIsAi ? 'AI' : 'Edited'}
                  />
                )}
                <Tooltip title="Translate again with AI">
                  <span>
                    <IconButton
                      size="small"
                      onClick={() => handleRetranslate(card)}
                      disabled={busy || !hasText(card)}
                    >
                      {busy ? (
                        <CircularProgress size={16} />
                      ) : (
                        <RefreshIcon fontSize="small" />
                      )}
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>

              {isEditMode && (
                <TextField
                  multiline
                  fullWidth
                  minRows={4}
                  maxRows={10}
                  size="small"
                  placeholder={
                    busy ? 'AI is translating…' : 'Enter text for this card…'
                  }
                  value={text}
                  disabled={busy}
                  onChange={(e) => handleTextChange(card.cardId, e.target.value)}
                  onBlur={() => {
                    if (saveTimers.current[card.cardId]) {
                      saveNow(card.cardId, text);
                    }
                  }}
                  slotProps={{ htmlInput: { lang: 'bg', spellCheck: true } }}
                />
              )}
            </Paper>
          );
        })}
      </Box>

      {!cards.length && (
        <Typography {...t.p.body1} color="text.secondary">
          No cards match your search.
        </Typography>
      )}

      {createPortal(
        <div id="deck-print-area">
          <DeckPrintCover deck={deck} />
          <DeckPrintInsight deck={deck} />
          <div className="print-cards">
            {deck.cards.map((card) => (
              <div className="print-card" key={card.cardId}>
                <img
                  src={card.imageUrl || CARD_IMG_PLACEHOLDER}
                  alt={card.name}
                />
                {textOf(card) && (
                  <div className="print-card-text">{textOf(card)}</div>
                )}
              </div>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </Box>
  );
};

export default DeckTranslationView;
