import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import StyleIcon from '@mui/icons-material/Style';
import { toast } from 'react-toastify';
import type { IDeckSummary } from '@card-collection-manager-app/shared';
import { useDecksManager } from '../../../contexts/SDKContext';
import { useConfirm } from '../../../hooks/useConfirm';
import { t } from '../../../constants';
import { errorMessage } from './deckUtils';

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
    px: { xs: 1.5, sm: 2 },
    py: 1,
    gap: 1,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
    gap: { xs: 1.5, sm: 2 },
    px: { xs: 1.5, sm: 2 },
    pb: 4,
    alignContent: 'start',
  },
  tile: {
    cursor: 'pointer',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
    border: 1,
    borderColor: 'divider',
    '&:hover': {
      transform: 'translateY(-2px)',
      borderColor: 'primary.main',
    },
  },
  cover: {
    height: 120,
    backgroundColor: 'action.hover',
    backgroundSize: 'cover',
    // Card art sits in the upper part of the card image.
    backgroundPosition: 'center 28%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'text.disabled',
  },
  tileBody: {
    display: 'flex',
    alignItems: 'center',
    gap: 1,
    p: 1.5,
  },
  tileText: { flex: 1, minWidth: 0 },
  tileName: {
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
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

type NameDialogState =
  | { open: false }
  | { open: true; deck: IDeckSummary | null; name: string };

const DeckList = () => {
  const decksManager = useDecksManager();
  const navigate = useNavigate();
  const { confirm } = useConfirm();

  const [decks, setDecks] = useState<IDeckSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dialog, setDialog] = useState<NameDialogState>({ open: false });
  const [isSaving, setIsSaving] = useState(false);

  const fetchDecks = useCallback(async () => {
    setIsLoading(true);
    try {
      setDecks(await decksManager.getDecks());
    } catch (error) {
      toast.error(errorMessage(error, 'Could not load decks'));
    } finally {
      setIsLoading(false);
    }
  }, [decksManager]);

  useEffect(() => {
    fetchDecks();
  }, [fetchDecks]);

  const handleSave = async () => {
    if (!dialog.open || !dialog.name.trim()) return;
    setIsSaving(true);
    try {
      if (dialog.deck) {
        await decksManager.renameDeck(dialog.deck.id, dialog.name);
        setDialog({ open: false });
        await fetchDecks();
      } else {
        const deck = await decksManager.createDeck(dialog.name);
        setDialog({ open: false });
        navigate(`/decks/${deck.id}`);
      }
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save deck'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (deck: IDeckSummary) => {
    const confirmed = await confirm({
      title: 'Delete deck',
      message: `Delete "${deck.name}"? Card translations are kept.`,
      variant: 'warning',
      confirmText: 'Delete',
    });
    if (!confirmed) return;
    try {
      await decksManager.deleteDeck(deck.id);
      setDecks((prev) => prev.filter((d) => d.id !== deck.id));
    } catch (error) {
      toast.error(errorMessage(error, 'Could not delete deck'));
    }
  };

  return (
    <Box sx={STYLES.container}>
      <Box sx={STYLES.toolbar}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography {...t.h6}>Decks</Typography>
          {!isLoading && <Chip label={`${decks.length}`} size="small" />}
        </Box>
        <Button
          size="small"
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setDialog({ open: true, deck: null, name: '' })}
        >
          New deck
        </Button>
      </Box>

      {isLoading ? (
        <Box sx={STYLES.emptyState}>
          <CircularProgress />
        </Box>
      ) : decks.length === 0 ? (
        <Box sx={STYLES.emptyState}>
          <StyleIcon sx={{ fontSize: 56 }} color="disabled" />
          <Typography {...t.p.body1}>
            No decks yet. Create one, add cards and translate them for your
            friends.
          </Typography>
          <Button
            variant="outlined"
            startIcon={<AddIcon />}
            onClick={() => setDialog({ open: true, deck: null, name: '' })}
          >
            Create your first deck
          </Button>
        </Box>
      ) : (
        <Box sx={STYLES.grid}>
          {decks.map((deck) => (
            <Paper
              key={deck.id}
              sx={STYLES.tile}
              elevation={2}
              onClick={() => navigate(`/decks/${deck.id}`)}
            >
              <Box
                sx={{
                  ...STYLES.cover,
                  backgroundImage: deck.coverImageUrl
                    ? `url("${deck.coverImageUrl}")`
                    : undefined,
                }}
              >
                {!deck.coverImageUrl && <StyleIcon sx={{ fontSize: 40 }} />}
              </Box>
              <Box sx={STYLES.tileBody}>
                <Box sx={STYLES.tileText}>
                  <Typography sx={STYLES.tileName}>{deck.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {deck.totalCards} cards · {deck.uniqueCards} unique
                  </Typography>
                </Box>
                <Tooltip title="Rename">
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDialog({ open: true, deck, name: deck.name });
                    }}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Delete">
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(deck);
                    }}
                  >
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Box>
            </Paper>
          ))}
        </Box>
      )}

      <Dialog
        open={dialog.open}
        onClose={() => !isSaving && setDialog({ open: false })}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>
          {dialog.open && dialog.deck ? 'Rename deck' : 'New deck'}
        </DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Deck name"
            value={dialog.open ? dialog.name : ''}
            onChange={(e) =>
              dialog.open && setDialog({ ...dialog, name: e.target.value })
            }
            onKeyDown={(e) => e.key === 'Enter' && handleSave()}
            disabled={isSaving}
            slotProps={{ htmlInput: { maxLength: 100 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button
            color="inherit"
            onClick={() => setDialog({ open: false })}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={isSaving || !dialog.open || !dialog.name.trim()}
          >
            {isSaving ? <CircularProgress size={18} /> : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DeckList;
