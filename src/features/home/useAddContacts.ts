import { useTranslation } from 'react-i18next';
import { checkPhones } from '@/api/home';
import { toast, toastError } from '@/components/ui/toast';
import { dedupeCandidates } from '@/lib/contacts/parse';
import { useTree } from '@/state/tree';

/** Adds raw {name, phone} pairs to the tree, then marks numbers the admin already has. */
export function useAddContacts() {
  const { t } = useTranslation();
  return (raw: readonly { name: string; phone: string }[]): number => {
    const candidates = dedupeCandidates(raw);
    if (!candidates.length) {
      toastError(t('home.tree.add.nothing'));
      return 0;
    }
    const { added, duplicates } = useTree.getState().add(candidates);
    if (!added.length) {
      toast(t('home.tree.add.allDuplicates'));
      return 0;
    }
    toast(
      duplicates
        ? t('home.tree.add.addedWithDup', { count: added.length, dup: duplicates })
        : t('home.tree.add.added', { count: added.length }),
    );
    void checkPhones(added)
      .then((known) => {
        useTree.getState().markKnown(known);
      })
      .catch(() => undefined);
    return added.length;
  };
}
