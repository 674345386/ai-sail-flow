import { createContext, useContext } from 'react';
import { Check } from 'lucide-react';
import { INTELLIGENT_UI_SCHEMES, type IntelligentUIEngine } from '../../shared/agent-presentation';
import type { useUIScheme } from '../useUIScheme';

export const SchemeContext = createContext<ReturnType<typeof useUIScheme> | null>(null);

export function SchemeHeader({ id }: { id: IntelligentUIEngine }) {
  const admin = useContext(SchemeContext);
  const label = INTELLIGENT_UI_SCHEMES.find(item => item.id === id)!.label;
  return (
    <header className="studio-scheme-head">
      <h3>{label}</h3>
      {admin?.config && (admin.config.engine === id
        ? <span className="studio-current-scheme" role="status"><Check size={13} aria-hidden />全站默认</span>
        : <button
            type="button"
            className="studio-set-scheme"
            disabled={!!admin.pending}
            aria-label={`将 ${label} 设为全站默认`}
            onClick={() => void admin.select(id)}
          >{admin.pending === id ? '保存中…' : '设为全站默认'}</button>
      )}
    </header>
  );
}
