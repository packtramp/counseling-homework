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
