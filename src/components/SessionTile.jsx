import RichTextEditor from './RichTextEditor';
import { toLocalInputValue, endedLabel } from '../utils/sessionEnd';

// Strip HTML → first non-empty line, for the collapsed tile's topic.
function firstLine(html) {
  if (!html) return '';
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const text = (tmp.textContent || '').replace(/ /g, ' ');
  const line = text.split('\n').map(s => s.trim()).find(Boolean) || '';
  return line.length > 90 ? line.slice(0, 90) + '…' : line;
}

const DURATIONS = [
  ['', '—'], ['30', '30m'], ['45', '45m'], ['60', '1h'], ['75', '1h15'],
  ['90', '1h30'], ['105', '1h45'], ['120', '2h'], ['150', '2h30'], ['180', '3h'],
];
function durLabel(min) {
  if (!min) return '';
  const m = parseInt(min, 10);
  if (isNaN(m)) return '';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h}h${r ? String(r).padStart(2, '0') : ''}` : `${r}m`;
}

// One accordion tile for a single counseling session. Counselor: editable. readOnly (a counselor-added
// partner): no date/duration/delete controls, notes shown read only (or a line saying they aren't shared).
export default function SessionTile({
  session, notesContent, isOpen, onToggle, hwCount, dateLabel, dateTimeValue,
  onChangeDate, onChangeDuration, onDelete, onSaveNotes, onEndSession, onChangeEnd, readOnly = false,
}) {
  const ended = endedLabel(session);
  const topic = firstLine(notesContent);
  const dur = durLabel(session.duration);

  return (
    <div className={`session-tile ${isOpen ? 'open' : ''}`}>
      <button type="button" className="session-tile-head" onClick={onToggle}>
        <span className="session-tile-chevron">{isOpen ? '▾' : '▸'}</span>
        <span className="session-tile-title">
          <span className="session-tile-date">{dateLabel}</span>
          {topic && <span className="session-tile-topic">{topic}</span>}
        </span>
        <span className="session-tile-badges">
          {ended && <span className="session-tile-ended">{ended}</span>}
          {dur && <span className="session-tile-dur">{dur}</span>}
          {session.isJoint && <span className="joint-badge">Joint</span>}
          <span className="session-tile-hw">{hwCount} hw</span>
        </span>
      </button>

      {isOpen && readOnly && (
        <div className="session-tile-body">
          {ended && <p className="session-ended-line">{ended}</p>}
          {notesContent
            ? <RichTextEditor content={notesContent} readOnly={true} />
            : <p className="empty-list">No notes shared for this session.</p>}
        </div>
      )}
      {isOpen && !readOnly && (
        <div className="session-tile-body">
          <div className="session-tile-controls">
            <label>Date:</label>
            <input
              type="datetime-local"
              value={dateTimeValue}
              onChange={(e) => onChangeDate(e.target.value)}
              className="session-date-input"
            />
            <select
              className="session-duration-select"
              value={session.duration || ''}
              onChange={(e) => onChangeDuration(e.target.value)}
            >
              {DURATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {session.endedAt ? (
              <span className="session-end-edit">
                <label>Ended:</label>
                <input
                  type="datetime-local"
                  value={toLocalInputValue(session.endedAt)}
                  onChange={(e) => onChangeEnd && onChangeEnd(e.target.value)}
                  className="session-date-input"
                  aria-label="Session end time"
                />
                <button type="button" className="session-end-clear" onClick={() => onChangeEnd && onChangeEnd('')} title="Clear the end time">&times;</button>
              </span>
            ) : (
              onEndSession && <button type="button" className="end-session-btn" onClick={onEndSession} title="Stamp now as this session's end time">End session</button>
            )}
            <button type="button" className="delete-session-btn" onClick={onDelete} title="Delete this session">Delete</button>
          </div>
          <RichTextEditor
            content={notesContent || ''}
            onChange={onSaveNotes}
            placeholder="Session notes... (the first line becomes the session topic)"
          />
        </div>
      )}
    </div>
  );
}
