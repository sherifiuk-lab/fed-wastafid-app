import { useParams } from 'react-router';
import { HostPage } from './HostPage';
import { WatchPage } from './WatchPage';

/** `/live/new` broadcasts, `/live/<id>` watches: one file on demand for both. */
export function LivePage() {
  const { id = '' } = useParams();
  return id === 'new' ? <HostPage /> : <WatchPage id={id} />;
}
