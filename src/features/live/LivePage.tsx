import '@fontsource-variable/alexandria';
import { useEffect } from 'react';
import { useParams } from 'react-router';
import { HostPage } from './HostPage';
import { WatchPage } from './WatchPage';

/** `/live/new` broadcasts, `/live/<id>` watches: one file on demand for both. */
export function LivePage() {
  const { id = '' } = useParams();
  // Its own typeface, for the sheets it opens too: those are drawn outside of it.
  useEffect(() => {
    document.documentElement.dataset.live = '';
    return () => {
      delete document.documentElement.dataset.live;
    };
  }, []);
  return id === 'new' ? <HostPage /> : <WatchPage id={id} />;
}
