import type { Item } from "@/hooks/useHistory";
export default function History({ items, onPick, onClear }: { items: Item[]; onPick: (q: string) => void; onClear: () => void }) {
  return (
    <aside className="panel p-3 h-fit">
      <div className="flex"><h2 className="font-semibold mr-auto">History</h2>{items.length > 0 && <button className="link text-sm" onClick={onClear}>Clear</button>}</div>
      {items.map((i) => <button key={i.id} className="row" title={new Date(i.created_at).toLocaleString()} onClick={() => onPick(i.query)}>{i.query}</button>)}
      {!items.length && <p className="muted text-sm">Nothing yet.</p>}
    </aside>
  );
}
