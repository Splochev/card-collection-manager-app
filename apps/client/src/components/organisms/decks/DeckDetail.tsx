import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import StyleIcon from '@mui/icons-material/Style';
import TranslateIcon from '@mui/icons-material/Translate';
import PsychologyIcon from '@mui/icons-material/Psychology';
import { toast } from 'react-toastify';
import type { IDeck, IDeckCard } from '@card-collection-manager-app/shared';
import { useDecksManager } from '../../../contexts/SDKContext';
import { t } from '../../../constants';
import DeckTranslationView from './DeckTranslationView';
import DeckInsightView from './DeckInsightView';
import DeckAddCardsDialog from './DeckAddCardsDialog';
import DeckCardsBoard from './DeckCardsBoard';
import { deckToText, errorMessage, totalCount } from './deckUtils';

type Mode = 'deck' | 'translate' | 'insight';

const MODES: Mode[] = ['deck', 'translate', 'insight'];

const STYLES = {
  container: {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
  },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    px: { xs: 1.5, sm: 2 },
    py: 1,
    gap: 1,
  },
  titleBox: {
    display: 'flex',
    alignItems: 'center',
    gap: 1,
    minWidth: 0,
  },
  title: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  actions: { display: 'flex', gap: 1, flexWrap: 'wrap' },
  content: { px: { xs: 1.5, sm: 2 }, pb: 4 },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    gap: 2,
    color: 'text.secondary',
    textAlign: 'center',
    px: 2,
  },
};

const DeckDetail = ({ deckId }: { deckId: number }) => {
  const decksManager = useDecksManager();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const modeParam = searchParams.get('mode') as Mode | null;
  const mode: Mode = modeParam && MODES.includes(modeParam) ? modeParam : 'deck';
  const filter = (searchParams.get('filter') || '').toLowerCase();

  const [deck, setDeck] = useState<IDeck | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [importOpen, setImportOpen] = useState(false);

  const fetchDeck = useCallback(async () => {
    try {
      setDeck(await decksManager.getDeck(deckId));
    } catch (error) {
      toast.error(errorMessage(error, 'Could not load deck'));
      navigate('/decks');
    } finally {
      setIsLoading(false);
    }
  }, [decksManager, deckId, navigate]);

  useEffect(() => {
    setIsLoading(true);
    fetchDeck();
  }, [fetchDeck]);

  const setMode = (next: Mode | null) => {
    if (!next) return;
    const params = new URLSearchParams(searchParams);
    if (next !== 'deck') params.set('mode', next);
    else params.delete('mode');
    setSearchParams(params, { replace: true });
  };

  const visibleCards = useMemo(() => {
    const cards = deck?.cards ?? [];
    if (!filter) return cards;
    return cards.filter(
      (c) =>
        c.name.toLowerCase().includes(filter) ||
        (c.translation || '').toLowerCase().includes(filter),
    );
  }, [deck, filter]);

  const handleReorder = async (cardIds: number[]) => {
    // Optimistic update; reload from the server if it fails.
    setDeck((prev) => {
      if (!prev) return prev;
      const byId = new Map(prev.cards.map((c) => [c.cardId, c] as const));
      return {
        ...prev,
        cards: cardIds
          .map((id) => byId.get(id))
          .filter((c): c is IDeckCard => !!c),
      };
    });
    try {
      await decksManager.reorderCards(deckId, cardIds);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the new order'));
      fetchDeck();
    }
  };

  const handleChangeCount = async (card: IDeckCard, count: number) => {
    // Optimistic update; reload from the server if it fails.
    setDeck((prev) =>
      prev
        ? {
            ...prev,
            cards: prev.cards
              .map((c) => (c.cardId === card.cardId ? { ...c, count } : c))
              .filter((c) => c.count > 0),
          }
        : prev,
    );
    try {
      await decksManager.setCardCount(deckId, card.cardId, count);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update deck'));
      fetchDeck();
    }
  };

  const handleCopy = async () => {
    if (!deck) return;
    await navigator.clipboard.writeText(deckToText(deck.cards));
    toast.success('Deck list copied');
  };

  if (isLoading || !deck) {
    return (
      <Box sx={STYLES.emptyState}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={STYLES.container}>
      <Box sx={STYLES.toolbar}>
        <Box sx={STYLES.titleBox}>
          <Tooltip title="All decks">
            <IconButton size="small" onClick={() => navigate('/decks')}>
              <ArrowBackIcon />
            </IconButton>
          </Tooltip>
          <Typography {...t.h6} sx={STYLES.title}>
            {deck.name}
          </Typography>
          <Chip
            label={
              mode === 'deck'
                ? `${totalCount(deck.cards)} cards`
                : `${deck.cards.length} unique`
            }
            size="small"
          />
        </Box>

        <Box sx={STYLES.actions}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={mode}
            onChange={(_, next) => setMode(next)}
            color="primary"
          >
            <ToggleButton value="deck">
              <StyleIcon fontSize="small" sx={{ mr: 0.5 }} />
              Deck
            </ToggleButton>
            <ToggleButton value="translate">
              <TranslateIcon fontSize="small" sx={{ mr: 0.5 }} />
              Translate
            </ToggleButton>
            <ToggleButton value="insight">
              <PsychologyIcon fontSize="small" sx={{ mr: 0.5 }} />
              Insight
            </ToggleButton>
          </ToggleButtonGroup>

          {mode === 'deck' && (
            <>
              <Button
                size="small"
                variant="outlined"
                startIcon={<ContentCopyIcon />}
                onClick={handleCopy}
                disabled={!deck.cards.length}
              >
                Copy
              </Button>
              <Button
                size="small"
                variant="contained"
                startIcon={<PlaylistAddIcon />}
                onClick={() => setImportOpen(true)}
              >
                Add cards
              </Button>
            </>
          )}
        </Box>
      </Box>

      {deck.cards.length === 0 ? (
        <Box sx={STYLES.emptyState}>
          <StyleIcon sx={{ fontSize: 56 }} color="disabled" />
          <Typography {...t.p.body1}>This deck has no cards yet.</Typography>
          <Button
            variant="outlined"
            startIcon={<PlaylistAddIcon />}
            onClick={() => setImportOpen(true)}
          >
            Add cards
          </Button>
        </Box>
      ) : mode === 'deck' ? (
        <Box sx={STYLES.content}>
          {filter ? (
            <Typography {...t.p.body2} color="text.secondary" sx={{ mb: 1 }}>
              Clear the search to reorder cards.
            </Typography>
          ) : (
            <Typography {...t.p.body2} color="text.secondary" sx={{ mb: 1 }}>
              Drag a card to change its place in the deck.
            </Typography>
          )}
          <DeckCardsBoard
            cards={visibleCards}
            dragDisabled={!!filter}
            onChangeCount={handleChangeCount}
            onReorder={handleReorder}
          />
          {!visibleCards.length && (
            <Typography {...t.p.body1} color="text.secondary">
              No cards match your search.
            </Typography>
          )}
        </Box>
      ) : mode === 'insight' ? (
        <DeckInsightView deck={deck} onDeckChange={setDeck} />
      ) : (
        <DeckTranslationView
          deck={deck}
          cards={visibleCards}
          onDeckChange={setDeck}
        />
      )}

      <DeckAddCardsDialog
        open={importOpen}
        deck={deck}
        onClose={() => setImportOpen(false)}
        onAdded={fetchDeck}
      />
    </Box>
  );
};

export default DeckDetail;
