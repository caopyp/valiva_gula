import { useStore, type RightTab } from '../../state/store';
import { PropertiesPanel } from './PropertiesPanel';
import { SectionsPanel } from './SectionsPanel';
import { ResultsPanel } from './ResultsPanel';
import { ProjectPanel } from './ProjectPanel';

const TABS: { id: RightTab; label: string }[] = [
  { id: 'props', label: 'Vlastnosti' },
  { id: 'sections', label: 'Rezy' },
  { id: 'results', label: 'Výsledky' },
  { id: 'project', label: 'Projekt' },
];

export function RightPanel() {
  const tab = useStore((s) => s.rightTab);
  const set = useStore((s) => s.set);
  const res = useStore((s) => s.project.result);
  const nBad = res?.places.filter((p) => p.status === 2).length ?? 0;
  return (
    <aside className="right-panel">
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => set({ rightTab: t.id })}>
            {t.label}
            {t.id === 'results' && nBad > 0 && <span className="badge">{nBad}</span>}
          </button>
        ))}
      </div>
      <div className="panel-scroll">
        {tab === 'props' && <PropertiesPanel />}
        {tab === 'sections' && <SectionsPanel />}
        {tab === 'results' && <ResultsPanel />}
        {tab === 'project' && <ProjectPanel />}
      </div>
    </aside>
  );
}
