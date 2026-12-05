import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Box, Chip, IconButton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import type { IDeckCard } from '@card-collection-manager-app/shared';
import { t } from '../../../constants';
import { CARD_IMG_PLACEHOLDER, isExtraDeckCard, totalCount } from './deckUtils';

const STYLES = {
  sectionTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 1,
    mt: 1,
    mb: 1.5,
  },
  copiesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))',
    gap: { xs: 1, sm: 1.5 },
    mb: 3,
  },
  copy: {
    position: 'relative',
    borderRadius: 1,
    overflow: 'hidden',
    backgroundColor: 'action.hover',
    aspectRatio: '59 / 86',
    touchAction: 'manipulation',
    '& .copy-controls': { opacity: 0 },
    '&:hover .copy-controls, &:focus-within .copy-controls': { opacity: 1 },
    '@media (hover: none)': { '& .copy-controls': { opacity: 1 } },
  },
  copyImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
    pointerEvents: 'none',
    userSelect: 'none',
  },
  copyControls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    px: 0.5,
    py: 0.25,
    background: 'rgba(0, 0, 0, 0.65)',
    color: '#fff',
    transition: 'opacity 0.2s ease',
  },
  copyCount: {
    fontSize: '0.65rem',
    lineHeight: 1.1,
    flex: 1,
    textAlign: 'center',
  },
  overlay: {
    position: 'relative',
    borderRadius: 1,
    overflow: 'hidden',
    aspectRatio: '59 / 86',
    boxShadow: 8,
    cursor: 'grabbing',
    transform: 'rotate(3deg)',
  },
  overlayBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    fontWeight: 700,
  },
};

const copyId = (cardId: number, copy: number) => `${cardId}:${copy}`;
const cardIdOf = (id: string | number) => Number(String(id).split(':')[0]);

function SortableCopy({
  card,
  copy,
  dragDisabled,
  onChangeCount,
}: {
  card: IDeckCard;
  copy: number;
  dragDisabled: boolean;
  onChangeCount: (card: IDeckCard, count: number) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: copyId(card.cardId, copy), disabled: dragDisabled });

  return (
    <Box
      ref={setNodeRef}
      sx={{
        ...STYLES.copy,
        cursor: dragDisabled ? 'default' : 'grab',
        opacity: isDragging ? 0.3 : 1,
      }}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
    >
      <Box
        component="img"
        src={card.imageUrl || CARD_IMG_PLACEHOLDER}
        alt={card.name}
        title={card.name}
        loading="lazy"
        draggable={false}
        sx={STYLES.copyImg}
      />
      <Box
        className="copy-controls"
        sx={STYLES.copyControls}
        // Buttons must not start a drag (pointer or keyboard).
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <IconButton
          size="small"
          color="inherit"
          aria-label={`Remove one ${card.name}`}
          onClick={() => onChangeCount(card, card.count - 1)}
        >
          <RemoveIcon fontSize="small" />
        </IconButton>
        <Typography sx={STYLES.copyCount}>×{card.count}</Typography>
        <IconButton
          size="small"
          color="inherit"
          aria-label={`Add one ${card.name}`}
          onClick={() => onChangeCount(card, card.count + 1)}
        >
          <AddIcon fontSize="small" />
        </IconButton>
      </Box>
    </Box>
  );
}

/** One tile per copy: a card with count 3 is shown three times. */
function DeckSection({
  title,
  cards,
  dragDisabled,
  onChangeCount,
}: {
  title: string;
  cards: IDeckCard[];
  dragDisabled: boolean;
  onChangeCount: (card: IDeckCard, count: number) => void;
}) {
  if (!cards.length) return null;

  const ids = cards.flatMap((card) =>
    Array.from({ length: card.count }, (_, copy) => copyId(card.cardId, copy)),
  );

  return (
    <>
      <Box sx={STYLES.sectionTitle}>
        <Typography {...t.p.body1} sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        <Chip label={totalCount(cards)} size="small" />
      </Box>
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <Box sx={STYLES.copiesGrid}>
          {cards.flatMap((card) =>
            Array.from({ length: card.count }, (_, copy) => (
              <SortableCopy
                key={copyId(card.cardId, copy)}
                card={card}
                copy={copy}
                dragDisabled={dragDisabled}
                onChangeCount={onChangeCount}
              />
            )),
          )}
        </Box>
      </SortableContext>
    </>
  );
}

type Props = {
  /** Cards in deck order (may be filtered by search). */
  cards: IDeckCard[];
  /** Drag and drop is turned off while the list is filtered. */
  dragDisabled: boolean;
  onChangeCount: (card: IDeckCard, count: number) => void;
  /** Called with all card ids in their new order. */
  onReorder: (cardIds: number[]) => void;
};

/**
 * Main and Extra Deck grids. Dragging any copy of a card moves the card,
 * with all its copies, to where it is dropped.
 */
const DeckCardsBoard = ({
  cards,
  dragDisabled,
  onChangeCount,
  onReorder,
}: Props) => {
  const [activeCard, setActiveCard] = useState<IDeckCard | null>(null);

  const sensors = useSensors(
    // A small move is needed before a drag starts, so the +/- buttons still click.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // On touch screens, press and hold to drag so the page can still scroll.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const mainDeck = cards.filter((c) => !isExtraDeckCard(c));
  const extraDeck = cards.filter(isExtraDeckCard);

  const handleDragStart = ({ active }: DragStartEvent) => {
    setActiveCard(cards.find((c) => c.cardId === cardIdOf(active.id)) ?? null);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveCard(null);
    if (!over) return;

    const fromId = cardIdOf(active.id);
    const toId = cardIdOf(over.id);
    if (fromId === toId) return;

    // Cards only move within their own section (Main or Extra Deck).
    const section = [mainDeck, extraDeck].find(
      (list) =>
        list.some((c) => c.cardId === fromId) &&
        list.some((c) => c.cardId === toId),
    );
    if (!section) return;

    const ids = section.map((c) => c.cardId);
    const moved = arrayMove(ids, ids.indexOf(fromId), ids.indexOf(toId));
    const main = section === mainDeck ? moved : mainDeck.map((c) => c.cardId);
    const extra = section === extraDeck ? moved : extraDeck.map((c) => c.cardId);
    onReorder([...main, ...extra]);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveCard(null)}
    >
      <DeckSection
        title="Main Deck"
        cards={mainDeck}
        dragDisabled={dragDisabled}
        onChangeCount={onChangeCount}
      />
      <DeckSection
        title="Extra Deck"
        cards={extraDeck}
        dragDisabled={dragDisabled}
        onChangeCount={onChangeCount}
      />

      <DragOverlay>
        {activeCard && (
          <Box sx={STYLES.overlay}>
            <Box
              component="img"
              src={activeCard.imageUrl || CARD_IMG_PLACEHOLDER}
              alt={activeCard.name}
              sx={STYLES.copyImg}
            />
            {activeCard.count > 1 && (
              <Chip
                size="small"
                color="primary"
                label={`×${activeCard.count}`}
                sx={STYLES.overlayBadge}
              />
            )}
          </Box>
        )}
      </DragOverlay>
    </DndContext>
  );
};

export default DeckCardsBoard;
