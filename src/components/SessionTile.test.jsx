// SessionTile read-only mode (counselor-added partner): no edit controls, notes read only.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SessionTile from './SessionTile';

const session = { id: 's1', duration: 60, date: new Date('2026-12-01T18:00:00Z') };

describe('SessionTile readOnly', () => {
  it('shows no date input, duration select or Delete for a partner', () => {
    const { container } = render(<SessionTile session={session} readOnly isOpen notesContent="<p>Talked about James 4</p>" onToggle={() => {}} hwCount={2} dateLabel="Dec 1, 2026" />);
    expect(container.querySelector('input[type="datetime-local"]')).toBeNull();
    expect(container.querySelector('select')).toBeNull();
    expect(screen.queryByText('Delete')).toBeNull();
    expect(container.textContent).toContain('Talked about James 4');
  });
  it('says when no notes are shared', () => {
    render(<SessionTile session={session} readOnly isOpen notesContent="" onToggle={() => {}} hwCount={0} dateLabel="Dec 1, 2026" />);
    expect(screen.getByText('No notes shared for this session.')).toBeTruthy();
  });
  it('counselor mode keeps its controls', () => {
    const onDelete = vi.fn();
    const { container } = render(<SessionTile session={session} isOpen notesContent="" onToggle={() => {}} hwCount={0} dateLabel="x" dateTimeValue="2026-12-01T12:00" onChangeDate={() => {}} onChangeDuration={() => {}} onDelete={onDelete} onSaveNotes={() => {}} />);
    expect(container.querySelector('input[type="datetime-local"]')).not.toBeNull();
    fireEvent.click(screen.getByText('Delete'));
    expect(onDelete).toHaveBeenCalled();
  });
});

describe('SessionTile End session', () => {
  const base = { onToggle: () => {}, hwCount: 0, dateLabel: 'x', dateTimeValue: '2026-12-15T14:00', onChangeDate: () => {}, onChangeDuration: () => {}, onDelete: () => {}, onSaveNotes: () => {} };
  it('counselor: End session button until ended, then an editable end time + clear', () => {
    const onEnd = vi.fn(), onChangeEnd = vi.fn();
    const { rerender, container } = render(<SessionTile {...base} isOpen session={{ id: 's', date: new Date(2026, 11, 15, 14, 0) }} onEndSession={onEnd} onChangeEnd={onChangeEnd} />);
    fireEvent.click(screen.getByText('End session'));
    expect(onEnd).toHaveBeenCalled();
    rerender(<SessionTile {...base} isOpen session={{ id: 's', date: new Date(2026, 11, 15, 14, 0), endedAt: new Date(2026, 11, 15, 15, 45) }} onEndSession={onEnd} onChangeEnd={onChangeEnd} />);
    expect(screen.queryByText('End session')).toBeNull();
    const end = container.querySelector('input[aria-label="Session end time"]');
    expect(end.value).toBe('2026-12-15T15:45');
    fireEvent.change(end, { target: { value: '2026-12-15T15:30' } });
    expect(onChangeEnd).toHaveBeenCalledWith('2026-12-15T15:30');
    fireEvent.click(screen.getByTitle('Clear the end time'));
    expect(onChangeEnd).toHaveBeenCalledWith('');
    expect(screen.getAllByText('Ended 3:45 PM').length).toBeGreaterThan(0);
  });
  it('partner (readOnly): sees the end time, no End button and no end-time input', () => {
    const { container } = render(<SessionTile session={{ id: 's', date: new Date(2026, 11, 15, 14, 0), endedAt: new Date(2026, 11, 15, 15, 45) }} readOnly isOpen notesContent="" onToggle={() => {}} hwCount={0} dateLabel="x" />);
    expect(screen.queryByText('End session')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
    expect(screen.getAllByText('Ended 3:45 PM').length).toBe(2);   // header badge + body line
  });
});
