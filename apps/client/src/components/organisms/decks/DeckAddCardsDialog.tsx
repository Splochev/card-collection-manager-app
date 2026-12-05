import { useEffect, useMemo, useState } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import NotesIcon from '@mui/icons-material/Notes';
import { toast } from 'react-toastify';
import type {
  ICardSearchResult,
  IDeck,
} from '@card-collection-manager-app/shared';
import { useDecksManager } from '../../../contexts/SDKContext';
import { t } from '../../../constants';
import { CARD_IMG_PLACEHOLDER, errorMessage, parseDeckList } from './deckUtils';

type AddMode = 'search' | 'text';
type StagedCard = ICardSearchResult & { count: number };

const SEARCH_DELAY_MS = 300;

const STYLES = {
  tabs: { borderBottom: 1, borderColor: 'divider', px: 3 },
  content: { minHeight: 360 },
  option: { display: 'flex', alignItems: 'center', gap: 1.5 },
  optionImg: { width: 32, height: 46, objectFit: 'cover', borderRadius: 0.5 },
  stagedList: {
    mt: 2,
    display: 'flex',
    flexDirection: 'column',
    gap: 1,
    maxHeight: 320,
    overflowY: 'auto',
  },
  stagedRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 1.5,
    p: 1,
    borderRadius: 1,
    border: 1,
    borderColor: 'divider',
  },
  stagedName: { flex: 1, minWidth: 0 },
  ellipsis: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  counter: { display: 'flex', alignItems: 'center' },
  count: { minWidth: 24, textAlign: 'center', fontWeight: 600 },
};

function CardThumb({ card }: { card: ICardSearchResult }) {
  return (
    <Box
      component="img"
      src={card.imageUrl || CARD_IMG_PLACEHOLDER}
      alt=""
      loading="lazy"
      sx={STYLES.optionImg}
    />
  );
}

type Props = {
  open: boolean;
  deck: IDeck;
  onClose: () => void;
  /** Called after cards were added so the deck can be reloaded. */
  onAdded: () => Promise<void> | void;
};

const DeckAddCardsDialog = ({ open, deck, onClose, onAdded }: Props) => {
  const decksManager = useDecksManager();

  const [mode, setMode] = useState<AddMode>('search');
  const [text, setText] = useState('');
  const [staged, setStaged] = useState<StagedCard[]>([]);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<ICardSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const inDeck = useMemo(
    () => new Map(deck.cards.map((c) => [c.cardId, c.count] as const)),
    [deck.cards],
  );

  // Debounced autocomplete search; stale requests are aborted.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setOptions([]);
      setIsSearching(false);
      return;
    }
    const controller = new AbortController();
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        setOptions(await decksManager.searchCards(q, controller.signal));
      } catch (error) {
        if (!controller.signal.aborted) {
          toast.error(errorMessage(error, 'Card search failed'));
        }
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, decksManager]);

  const stageCard = (card: ICardSearchResult) => {
    setStaged((prev) =>
      prev.some((c) => c.cardId === card.cardId)
        ? prev.map((c) =>
            c.cardId === card.cardId ? { ...c, count: c.count + 1 } : c,
          )
        : [...prev, { ...card, count: 1 }],
    );
  };

  const changeStagedCount = (cardId: number, count: number) => {
    setStaged((prev) =>
      prev
        .map((c) => (c.cardId === cardId ? { ...c, count } : c))
        .filter((c) => c.count > 0),
    );
  };

  const items =
    mode === 'text'
      ? parseDeckList(text)
      : staged.map((c) => ({ name: c.name, count: c.count }));
  const itemCount = items.reduce((sum, i) => sum + i.count, 0);

  const handleClose = () => {
    if (!isSaving) onClose();
  };

  const handleAdd = async () => {
    if (!items.length) return;
    setIsSaving(true);
    try {
      const result = await decksManager.importCards(deck.id, items);
      await onAdded();
      if (result.notFound.length) {
        // Keep only the lines that failed so they can be fixed and retried.
        if (mode === 'text') setText(result.notFound.join('\n'));
        else setStaged((prev) => prev.filter((c) => result.notFound.includes(c.name)));
        toast.warning(
          `Added ${result.added} card(s). Not found: ${result.notFound.join(', ')}. Search the set on the Cards page first so the card is in the database.`,
          { autoClose: 10000 },
        );
      } else {
        if (mode === 'text') setText('');
        else setStaged([]);
        toast.success(`Added ${result.added} card(s)`);
        onClose();
      }
    } catch (error) {
      toast.error(errorMessage(error, 'Could not add cards'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle>Add cards to {deck.name}</DialogTitle>
      <Tabs
        value={mode}
        onChange={(_, next: AddMode) => setMode(next)}
        sx={STYLES.tabs}
      >
        <Tab
          value="search"
          label="Search"
          icon={<SearchIcon fontSize="small" />}
          iconPosition="start"
        />
        <Tab
          value="text"
          label="Paste list"
          icon={<NotesIcon fontSize="small" />}
          iconPosition="start"
        />
      </Tabs>

      <DialogContent sx={STYLES.content}>
        {mode === 'search' ? (
          <>
            <Autocomplete<ICardSearchResult>
              options={options}
              value={null}
              inputValue={query}
              onInputChange={(_, value, reason) => {
                // Keep the typed text after picking, so similar cards are quick to add.
                if (reason !== 'reset') setQuery(value);
              }}
              onChange={(_, card) => card && stageCard(card)}
              getOptionLabel={(card) => card.name}
              isOptionEqualToValue={(a, b) => a.cardId === b.cardId}
              filterOptions={(x) => x}
              loading={isSearching}
              disabled={isSaving}
              blurOnSelect={false}
              clearOnBlur={false}
              noOptionsText={
                query.trim().length < 2
                  ? 'Type at least 2 letters'
                  : 'No cards found'
              }
              renderOption={({ key, ...props }, card) => (
                <Box component="li" key={key} {...props} sx={STYLES.option}>
                  <CardThumb card={card} />
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography sx={STYLES.ellipsis}>{card.name}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {card.humanReadableCardType}
                      {inDeck.has(card.cardId) &&
                        ` · ${inDeck.get(card.cardId)}× in deck`}
                    </Typography>
                  </Box>
                </Box>
              )}
              renderInput={(params) => (
                <TextField
                  {...params}
                  autoFocus
                  margin="dense"
                  label="Card name"
                  placeholder="e.g. Zombie World"
                  slotProps={{
                    input: {
                      ...params.InputProps,
                      endAdornment: (
                        <>
                          {isSearching && <CircularProgress size={18} />}
                          {params.InputProps.endAdornment}
                        </>
                      ),
                    },
                  }}
                />
              )}
            />

            {staged.length === 0 ? (
              <Typography {...t.p.body2} color="text.secondary" sx={{ mt: 2 }}>
                Pick cards from the list. Picking the same card again adds
                another copy.
              </Typography>
            ) : (
              <Box sx={STYLES.stagedList}>
                {staged.map((card) => (
                  <Box key={card.cardId} sx={STYLES.stagedRow}>
                    <CardThumb card={card} />
                    <Box sx={STYLES.stagedName}>
                      <Typography sx={STYLES.ellipsis}>{card.name}</Typography>
                      {inDeck.has(card.cardId) && (
                        <Typography variant="caption" color="text.secondary">
                          Already {inDeck.get(card.cardId)}× in deck
                        </Typography>
                      )}
                    </Box>
                    <Box sx={STYLES.counter}>
                      <IconButton
                        size="small"
                        aria-label={`One less ${card.name}`}
                        onClick={() =>
                          changeStagedCount(card.cardId, card.count - 1)
                        }
                      >
                        <RemoveIcon fontSize="small" />
                      </IconButton>
                      <Typography sx={STYLES.count}>{card.count}</Typography>
                      <IconButton
                        size="small"
                        aria-label={`One more ${card.name}`}
                        onClick={() =>
                          changeStagedCount(card.cardId, card.count + 1)
                        }
                      >
                        <AddIcon fontSize="small" />
                      </IconButton>
                    </Box>
                    <IconButton
                      size="small"
                      aria-label={`Remove ${card.name}`}
                      onClick={() => changeStagedCount(card.cardId, 0)}
                    >
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </Box>
                ))}
              </Box>
            )}
          </>
        ) : (
          <>
            <Typography {...t.p.body2} sx={{ mb: 1.5 }}>
              One card per line: <code>3x Dark Magician</code>,{' '}
              <code>Dark Magician</code> or a set code like{' '}
              <code>LOB-EN005</code>. Copies are added to the ones already in
              the deck. Headers like <code>Monster:</code> are ignored.
            </Typography>
            <TextField
              multiline
              fullWidth
              minRows={8}
              maxRows={20}
              placeholder={'3x Dark Magician\n2x Pot of Greed\nLOB-EN005'}
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={isSaving}
            />
          </>
        )}
      </DialogContent>

      <DialogActions>
        <Button color="inherit" onClick={handleClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleAdd}
          disabled={isSaving || !items.length}
        >
          {isSaving ? (
            <CircularProgress size={18} />
          ) : itemCount ? (
            `Add ${itemCount} card${itemCount === 1 ? '' : 's'}`
          ) : (
            'Add'
          )}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default DeckAddCardsDialog;
