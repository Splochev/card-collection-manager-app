import { useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PsychologyIcon from '@mui/icons-material/Psychology';
import RefreshIcon from '@mui/icons-material/Refresh';
import { toast } from 'react-toastify';
import type { IDeck, IDeckCard } from '@card-collection-manager-app/shared';
import { useDecksManager } from '../../../contexts/SDKContext';
import { t } from '../../../constants';
import { CARD_IMG_PLACEHOLDER, errorMessage } from './deckUtils';

const STYLES = {
  wrapper: { px: { xs: 1.5, sm: 2 }, pb: 4 },
  controls: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 1,
    mb: 2,
  },
  hero: {
    p: { xs: 2, sm: 3 },
    mb: 2,
    border: 1,
    borderColor: 'divider',
    background: (theme: { palette: { mode: string } }) =>
      theme.palette.mode === 'dark'
        ? 'linear-gradient(135deg, rgba(124, 77, 255, 0.18), rgba(226, 193, 107, 0.08))'
        : 'linear-gradient(135deg, rgba(124, 77, 255, 0.10), rgba(226, 193, 107, 0.12))',
  },
  columns: {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
    gap: 2,
    alignItems: 'start',
  },
  section: { p: 2, border: 1, borderColor: 'divider' },
  sectionTitle: { mb: 1.5, fontWeight: 600 },
  list: { m: 0, pl: 2.5, '& li': { mb: 1 } },
  keyCards: { display: 'flex', flexDirection: 'column', gap: 1.5 },
  keyCard: { display: 'flex', gap: 1.5, alignItems: 'flex-start' },
  keyCardImg: {
    width: 56,
    flexShrink: 0,
    borderRadius: 0.5,
    display: 'block',
  },
  item: {
    p: 1.5,
    borderRadius: 1,
    backgroundColor: 'action.hover',
    '&:not(:last-child)': { mb: 1.5 },
  },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 0.75, mb: 1 },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: 2,
    py: 6,
    px: 2,
    color: 'text.secondary',
  },
};

/** A deck card name as a chip; hovering shows the card and its translation. */
const CardRef = ({ name, card }: { name: string; card?: IDeckCard }) => (
  <Tooltip
    placement="top"
    title={
      card ? (
        <Box sx={{ maxWidth: 240 }}>
          <Box
            component="img"
            src={card.imageUrl || CARD_IMG_PLACEHOLDER}
            alt={card.name}
            sx={{ width: '100%', display: 'block', borderRadius: 0.5 }}
          />
          {card.translation && (
            <Typography
              variant="caption"
              component="div"
              sx={{ mt: 1, whiteSpace: 'pre-wrap' }}
            >
              {card.translation}
            </Typography>
          )}
        </Box>
      ) : (
        ''
      )
    }
  >
    <Chip
      size="small"
      variant="outlined"
      label={name}
      avatar={
        card?.imageUrl ? <Avatar src={card.imageUrl} alt="" /> : undefined
      }
    />
  </Tooltip>
);

const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <Paper elevation={0} sx={STYLES.section}>
    <Typography {...t.h6} sx={STYLES.sectionTitle}>
      {title}
    </Typography>
    {children}
  </Paper>
);

const BulletList = ({ items }: { items: string[] }) => (
  <Box component="ul" sx={STYLES.list}>
    {items.map((item, i) => (
      <li key={i}>
        <Typography {...t.p.body2}>{item}</Typography>
      </li>
    ))}
  </Box>
);

interface DeckInsightViewProps {
  deck: IDeck;
  onDeckChange: (deck: IDeck) => void;
}

/**
 * AI analysis of the deck in Bulgarian: play style, key cards, combos,
 * card interactions, weaknesses and tips. Analyzing again lets the player
 * add instructions for the AI.
 */
const DeckInsightView = ({ deck, onDeckChange }: DeckInsightViewProps) => {
  const decksManager = useDecksManager();
  const [isGenerating, setIsGenerating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [instructions, setInstructions] = useState('');

  const cardsByName = useMemo(
    () => new Map(deck.cards.map((card) => [card.name, card] as const)),
    [deck.cards],
  );
  const insight = deck.insight;

  const openDialog = () => {
    setInstructions(deck.insightInstructions ?? '');
    setDialogOpen(true);
  };

  const handleGenerate = async (extra?: string) => {
    setDialogOpen(false);
    setIsGenerating(true);
    try {
      onDeckChange(await decksManager.generateInsight(deck.id, extra?.trim()));
    } catch (error) {
      toast.error(errorMessage(error, 'AI analysis failed'));
    } finally {
      setIsGenerating(false);
    }
  };

  const progress = isGenerating && (
    <Box sx={{ mb: 2 }}>
      <LinearProgress />
      <Typography {...t.p.body2} color="text.secondary" sx={{ mt: 1 }}>
        AI-ят разглежда всички карти в тестето. Това може да отнеме 1–3
        минути…
      </Typography>
    </Box>
  );

  if (!insight) {
    return (
      <Box sx={STYLES.wrapper}>
        {progress}
        <Box sx={STYLES.emptyState}>
          <PsychologyIcon sx={{ fontSize: 56 }} color="disabled" />
          <Typography {...t.p.body1} sx={{ maxWidth: 520 }}>
            AI ще анализира тестето: как се играе, кои са ключовите карти,
            комбота, кои карти си помагат, слабости и съвети.
          </Typography>
          <Button
            variant="contained"
            startIcon={<PsychologyIcon />}
            onClick={() => handleGenerate()}
            disabled={isGenerating}
          >
            Analyze deck
          </Button>
        </Box>
      </Box>
    );
  }

  const generatedOn = deck.insightGeneratedAt
    ? new Date(deck.insightGeneratedAt).toLocaleDateString('bg-BG', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null;

  const renderRefs = (names: string[]) =>
    names.length > 0 && (
      <Box sx={STYLES.chips}>
        {names.map((name) => (
          <CardRef key={name} name={name} card={cardsByName.get(name)} />
        ))}
      </Box>
    );

  return (
    <Box sx={STYLES.wrapper}>
      <Box sx={STYLES.controls}>
        <Button
          size="small"
          variant="outlined"
          startIcon={<RefreshIcon />}
          onClick={openDialog}
          disabled={isGenerating}
        >
          Analyze again
        </Button>
        {generatedOn && (
          <Typography {...t.p.body2} color="text.secondary">
            Анализ от {generatedOn}
          </Typography>
        )}
        {deck.insightInstructions && (
          <Tooltip title={deck.insightInstructions}>
            <Chip size="small" variant="outlined" label="С указания" />
          </Tooltip>
        )}
      </Box>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Analyze again</DialogTitle>
        <DialogContent>
          <Typography {...t.p.body2} color="text.secondary" sx={{ mb: 1 }}>
            Можеш да добавиш указания към AI-я за този анализ. Остави полето
            празно за обикновен анализ.
          </Typography>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            maxRows={10}
            margin="dense"
            label="Указания (по желание)"
            placeholder="Напр.: Обясни повече за комбото с Toon World. Играем срещу Dragon тесте."
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 2000 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setDialogOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="contained"
            startIcon={<PsychologyIcon />}
            onClick={() => handleGenerate(instructions)}
          >
            Analyze
          </Button>
        </DialogActions>
      </Dialog>

      {progress}

      {deck.insightIsStale && !isGenerating && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Тестето е променено след този анализ. Натисни „Analyze again“, за да
          го обновиш.
        </Alert>
      )}

      <Paper elevation={0} sx={STYLES.hero}>
        <Typography {...t.p.body2} color="text.secondary">
          Стил на игра
        </Typography>
        <Typography {...t.h5} sx={{ fontWeight: 700, mb: 1 }}>
          {insight.style}
        </Typography>
        <Typography {...t.p.body1}>{insight.summary}</Typography>
      </Paper>

      <Box sx={STYLES.columns}>
        <Box sx={{ display: 'grid', gap: 2 }}>
          {insight.keyCards.length > 0 && (
            <Section title="Ключови карти">
              <Box sx={STYLES.keyCards}>
                {insight.keyCards.map((keyCard) => {
                  const card = cardsByName.get(keyCard.name);
                  return (
                    <Box key={keyCard.name} sx={STYLES.keyCard}>
                      <Box
                        component="img"
                        src={card?.imageUrl || CARD_IMG_PLACEHOLDER}
                        alt={keyCard.name}
                        sx={STYLES.keyCardImg}
                      />
                      <Box>
                        <Typography {...t.p.body2} sx={{ fontWeight: 600 }}>
                          {keyCard.name}
                          {card && card.count > 1 ? ` ×${card.count}` : ''}
                        </Typography>
                        <Typography {...t.p.body2} color="text.secondary">
                          {keyCard.role}
                        </Typography>
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Section>
          )}

          <Section title="Слабости">
            <BulletList items={insight.weaknesses} />
          </Section>

          <Section title="Съвети">
            <BulletList items={insight.tips} />
          </Section>
        </Box>

        <Box sx={{ display: 'grid', gap: 2 }}>
          {insight.combos.length > 0 && (
            <Section title="Комбота">
              {insight.combos.map((combo, i) => (
                <Box key={i} sx={STYLES.item}>
                  <Typography {...t.p.body1} sx={{ fontWeight: 600, mb: 1 }}>
                    {combo.title}
                  </Typography>
                  {renderRefs(combo.cards)}
                  <Box component="ol" sx={{ ...STYLES.list, mb: 0 }}>
                    {combo.steps.map((step, j) => (
                      <li key={j}>
                        <Typography {...t.p.body2}>{step}</Typography>
                      </li>
                    ))}
                  </Box>
                </Box>
              ))}
            </Section>
          )}

          {insight.interactions.length > 0 && (
            <Section title="Карти, които си помагат">
              {insight.interactions.map((item, i) => (
                <Box key={i} sx={STYLES.item}>
                  {renderRefs(item.cards)}
                  <Typography {...t.p.body2}>{item.explanation}</Typography>
                </Box>
              ))}
            </Section>
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default DeckInsightView;
