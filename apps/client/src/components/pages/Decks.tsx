import { useParams } from 'react-router-dom';
import DeckList from '../organisms/decks/DeckList';
import DeckDetail from '../organisms/decks/DeckDetail';

const Decks = () => {
  const { deckId } = useParams();
  const id = Number(deckId);

  return deckId && Number.isInteger(id) ? (
    <DeckDetail key={id} deckId={id} />
  ) : (
    <DeckList />
  );
};

export default Decks;
