import { useEffect } from 'react';
import { useStore, resultIsCurrent, currentRadius } from '../state/store';
import { TopBar } from './TopBar';
import { LeftPanel } from './panels/LeftPanel';
import { RightPanel } from './panels/RightPanel';
import { Viewport } from './viewport/Viewport';
import { ProjectsDialog, SettingsDialog, SectionDialog, PdfDialog, HelpDialog, MeshDialog } from './dialogs/Dialogs';
import { finishConductor } from './viewport/SceneContent';
import { deleteSelection, duplicateSelection } from '../state/actions';

function Toast() {
  const toast = useStore((s) => s.toast);
  const set = useStore((s) => s.set);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => set({ toast: null }), toast.kind === 'error' ? 6000 : 3500);
    return () => clearTimeout(t);
  }, [toast, set]);
  if (!toast) return null;
  return (
    <div className={`toast ${toast.kind}`} onClick={() => set({ toast: null })}>
      {toast.text}
    </div>
  );
}

function StatusBar() {
  const cursor = useStore((s) => s.cursor);
  const project = useStore((s) => s.project);
  const savedAt = useStore((s) => s.savedAt);
  const snap = useStore((s) => s.snap);
  const snapV = useStore((s) => s.snapVertices);
  const set = useStore((s) => s.set);
  const res = project.result;
  const cur = resultIsCurrent(project);
  return (
    <footer className="statusbar">
      <span className="mono">
        {cursor ? `X ${cursor[0].toFixed(3)}  Y ${cursor[1].toFixed(3)}  Z ${cursor[2].toFixed(3)} m` : 'X —  Y —  Z —'}
      </span>
      <span>
        Prichytenie:{' '}
        <select value={snap} onChange={(e) => set({ snap: Number(e.target.value) })}>
          <option value={0}>vypnuté</option>
          <option value={0.01}>0,01 m</option>
          <option value={0.05}>0,05 m</option>
          <option value={0.1}>0,1 m</option>
          <option value={0.25}>0,25 m</option>
          <option value={0.5}>0,5 m</option>
          <option value={1}>1 m</option>
        </select>{' '}
        <label>
          <input type="checkbox" checked={snapV} onChange={(e) => set({ snapVertices: e.target.checked })} /> k vrcholom
        </label>
      </span>
      <span>
        LPS {project.calc.lpsClass}, R = {currentRadius(project)} m
      </span>
      <span className={res ? (cur ? 'ok' : 'rev') : 'muted'}>
        {res ? (cur ? `Výsledok aktuálny (${res.places.filter((p) => p.status === 2).length} nechránených miest)` : 'Výsledok nie je aktuálny') : 'Bez výpočtu'}
      </span>
      <span className="muted right">{savedAt ? `Uložené ${new Date(savedAt).toLocaleTimeString('sk')}` : 'Neuložené'}</span>
    </footer>
  );
}

function useKeyboard() {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const st = useStore.getState();
      if (st.dialog) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (ctrl && k === 'z' && !e.shiftKey) {
        e.preventDefault();
        st.undo();
      } else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault();
        st.redo();
      } else if (ctrl && k === 's') {
        e.preventDefault();
        st.save();
      } else if (ctrl && k === 'd') {
        e.preventDefault();
        duplicateSelection([1, 1, 0]);
      } else if (e.key === 'Delete') {
        deleteSelection();
      } else if (e.key === 'Escape') {
        if (st.draft.length) useStore.setState({ draft: [] });
        else if (st.tool !== 'select') st.setTool('select');
        else if (st.vertexSel) useStore.setState({ vertexSel: null });
        else st.select([]);
      } else if (e.key === 'Enter' && st.tool === 'conductor') {
        finishConductor();
      } else if (e.key === 'Backspace' && st.tool === 'conductor' && st.draft.length) {
        e.preventDefault();
        useStore.setState({ draft: st.draft.slice(0, -1) });
      } else if (!ctrl && k === 'w') st.set({ transformMode: 'translate' });
      else if (!ctrl && k === 'e') st.set({ transformMode: 'rotate' });
      else if (!ctrl && k === 'r') st.set({ transformMode: 'scale' });
      else if (!ctrl && k === 'f') st.requestView(st.selection.length ? 'selection' : 'fit');
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
}

export function App() {
  const dialog = useStore((s) => s.dialog);
  useKeyboard();
  useEffect(() => {
    useStore.getState().requestView('iso');
    useStore.setState({ activeSectionId: useStore.getState().project.sections[0]?.id ?? null });
    const warn = (e: BeforeUnloadEvent) => {
      if (useStore.getState().dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  return (
    <div className="app">
      <TopBar />
      <div className="main">
        <LeftPanel />
        <Viewport />
        <RightPanel />
      </div>
      <StatusBar />
      <Toast />
      {dialog === 'projects' && <ProjectsDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'section' && <SectionDialog />}
      {dialog === 'pdf' && <PdfDialog />}
      {dialog === 'help' && <HelpDialog />}
      {dialog === 'mesh' && <MeshDialog />}
    </div>
  );
}
