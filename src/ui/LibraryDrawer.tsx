import { useEffect, useRef } from 'react';
import { addFolder, addToLibrary, choose, dragItem, hinted, removeFromLibrary, useFromLibrary } from './actions';
import { isDesktop } from './desktop';
import { Icon, type IconName } from './icons';
import { MEDIA, type Item, type Kind } from './library';
import { media } from './media';
import { useApp } from './store';
import { fmt } from './Timeline';
import { Tip } from './Tip';
import { ADD_FOLDER_HINT } from './words';

// what stands in for a thumbnail that could not be made, and for a song
const ICON: Record<Kind, IconName> = { video: 'film', picture: 'picture', song: 'song' };

// The library drawer, down the canvas's left edge: Add files and Add folder, then what is kept, videos and pictures and
// then songs. An item is dragged onto the window, or Use pressed, to use it. Not modal: the canvas beside it still works.
// Focus goes to it when it opens; Escape inside it calls onClose, which hands focus back to the Library button.
export function LibraryDrawer({ onClose }: { onClose(): void }) {
  const items = useApp((s) => s.library);
  const source = useApp(() => media.sourceFile?.name), song = useApp(() => media.songFile?.name);
  const picker = useRef<HTMLInputElement>(null), folder = useRef<HTMLInputElement>(null), first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const row = (item: Item) => (
    <li key={item.id} draggable onDragStart={(e) => { e.dataTransfer.setData(MEDIA, item.id); e.dataTransfer.effectAllowed = 'copy'; dragItem(item.id); }}>
      {item.thumb ? <img className="thumb" src={item.thumb} alt="" draggable={false} /> : <span className="thumb"><Icon name={ICON[item.kind]} /></span>}
      <span className="about">
        <span className="name">{item.name}</span>
        <span>{item.seconds > 0 && fmt(item.seconds)} {(item.name === source || item.name === song) && <span className="used">in use</span>}</span>
      </span>
      <button onClick={() => useFromLibrary(item.id)}>Use</button>
      {!item.demo && <Tip label="remove">
        <button className="remove" aria-label={`remove ${item.name}`} onClick={(e) => {
          // focus stays in the drawer, on the next row's Use (Add files after the last row), not on the page as this row goes
          const rows = [...e.currentTarget.closest('section')!.querySelectorAll('li')];
          (rows[rows.indexOf(e.currentTarget.closest('li')!) + 1]?.querySelector('button') ?? first.current)?.focus();
          removeFromLibrary(item.id);
        }}><Icon name="close" size={14} /></button>
      </Tip>}
    </li>
  );
  return (
    <section id="library" className="library" aria-label="Library"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}>
      <div className="adds">
        <button ref={first} className="add" onClick={() => (isDesktop ? choose('library') : picker.current?.click())}><Icon name="plus" size={16} /><span>Add files</span></button>
        <button className="add" onClick={() => (isDesktop ? addFolder() : folder.current?.click())} {...hinted(ADD_FOLDER_HINT)}>
          <Icon name="open" size={16} /><span>Add folder</span></button>
      </div>
      <input ref={picker} type="file" accept="video/*,image/*,audio/*" multiple hidden
        onChange={(e) => { addToLibrary([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {/* every file in the folder and the folders in it; addToLibrary keeps only videos, pictures and songs */}
      <input ref={folder} type="file" webkitdirectory="" multiple hidden
        onChange={(e) => { addToLibrary([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {items.every((i) => i.demo) && <p>Drop videos, pictures and songs anywhere to keep them here.</p>}
      <h3>Videos and pictures</h3>
      <ul>{items.filter((i) => i.kind !== 'song').map(row)}</ul>
      <h3>Songs</h3>
      <ul>{items.filter((i) => i.kind === 'song').map(row)}</ul>
    </section>
  );
}
