import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Check, Eye, EyeOff, GripVertical, LayoutGrid } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Page } from '../components/layout';
import { useToast } from '../components/ui';
import { fmtLong, greeting } from '../lib/dates';
import { useToday } from '../lib/hooks';
import { WIDGETS, setPrefs, usePrefs, type WidgetId } from '../lib/settings';
import {
  CoachWidget, EventsWidget, GoalsWidget, HabitsWidget, JournalWidget, ProgressWidget, StreakWidget, TasksWidget, WeekWidget, WellbeingWidget,
} from '../widgets/widgets';

const RENDER: Record<WidgetId, () => ReactNode> = {
  progress: () => <ProgressWidget />,
  tasks: () => <TasksWidget />,
  goals: () => <GoalsWidget />,
  habits: () => <HabitsWidget />,
  wellbeing: () => <WellbeingWidget />,
  week: () => <WeekWidget />,
  streak: () => <StreakWidget />,
  journal: () => <JournalWidget />,
  coach: () => <CoachWidget />,
  events: () => <EventsWidget />,
};

export default function Dashboard() {
  const prefs = usePrefs();
  const today = useToday();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  if (!prefs) return null;
  const layout = prefs.widgets;
  const shown = edit ? layout : layout.filter((w) => w.visible);

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = layout.findIndex((w) => w.id === e.active.id);
    const to = layout.findIndex((w) => w.id === e.over!.id);
    setPrefs({ widgets: arrayMove(layout, from, to) });
  };
  const toggle = (id: WidgetId) => setPrefs({ widgets: layout.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)) });

  return (
    <Page
      title={`${greeting()}${prefs.name ? `, ${prefs.name}` : ''}`}
      sub={fmtLong(today)}
      actions={edit
        ? <button className="btn primary" onClick={() => { setEdit(false); toast('Disposition enregistrée'); }}><Check size={16} />Terminer</button>
        : <button className="btn" onClick={() => setEdit(true)}><LayoutGrid size={16} /><span className="hide-sm">Personnaliser</span></button>}
    >
      {edit && (
        <div className="notice" style={{ marginBottom: 16 }}>
          <LayoutGrid size={16} />
          <span>Glissez les widgets par leur poignée pour les réordonner (ou Espace puis flèches au clavier). L'œil masque ou affiche un widget. Tout est enregistré automatiquement.</span>
        </div>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={shown.map((w) => w.id)} strategy={rectSortingStrategy} disabled={!edit}>
          <div className="widgets">
            {shown.map((w) => (
              <SortableWidget key={w.id} id={w.id} edit={edit} visible={w.visible} onToggle={() => toggle(w.id)}>
                {RENDER[w.id]()}
              </SortableWidget>
            ))}
          </div>
        </SortableContext>
      </DndContext>
      {!shown.length && <div className="empty"><strong>Tous les widgets sont masqués</strong><button className="btn" onClick={() => setEdit(true)}>Personnaliser</button></div>}
    </Page>
  );
}

function SortableWidget({ id, edit, visible, onToggle, children }: { id: WidgetId; edit: boolean; visible: boolean; onToggle: () => void; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const meta = WIDGETS.find((w) => w.id === id)!;
  return (
    <div ref={setNodeRef} className={`widget ${meta.wide ? 'wide' : ''} ${edit ? 'editing' : ''} ${!visible ? 'hidden-w' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined, position: 'relative' }}>
      {edit && (
        <div className="row" style={{ position: 'absolute', top: 10, right: 10, zIndex: 3, background: 'var(--surface-3)', borderRadius: 10, padding: 2 }}>
          <button className="btn ghost sm icon" onClick={onToggle} aria-label={visible ? `Masquer ${meta.label}` : `Afficher ${meta.label}`}>{visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
          <button className="drag-handle" {...attributes} {...listeners} aria-label={`Déplacer ${meta.label}`}><GripVertical size={16} /></button>
        </div>
      )}
      <div style={edit ? { pointerEvents: 'none' } : undefined}>{children}</div>
    </div>
  );
}
