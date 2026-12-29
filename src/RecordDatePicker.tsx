import { useState } from 'react';
import { displayDate } from './domain';

const weekdays = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const monthTitle = (year: number, month: number) =>
  new Intl.DateTimeFormat('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month, 1)),
  );
/** Days of one month with the number of blank cells that lead the grid. */
function monthGrid(year: number, month: number) {
  const days: { iso: string; day: number }[] = [];
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  for (let day = 1; day <= count; day++)
    days.push({ iso: new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10), day });
  return { lead: new Date(Date.UTC(year, month, 1)).getUTCDay(), days };
}

/**
 * Calendar for choosing a recording date.
 * - view: only today and dates that already hold recorded trips are selectable.
 * - backdate: any past date from the project start onwards, recorded or not.
 * Dates with recorded trips carry a dot indicator in both modes.
 */
export default function RecordDatePicker({
  mode,
  date,
  today,
  recorded,
  /** Project start date (ISO); empty when the project has none. */
  minDate = '',
  initialMonth,
  onPick,
  onClose,
}: {
  mode: 'view' | 'backdate';
  date: string;
  today: string;
  recorded: Set<string>;
  minDate?: string;
  /** Month to open on, e.g. yesterday when backdating from the quick button. */
  initialMonth?: string;
  onPick: (date: string) => void;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(() => (initialMonth ?? date).slice(0, 7));
  const [year, monthNumber] = month.split('-').map(Number);
  const { lead, days } = monthGrid(year, monthNumber - 1);
  const thisMonth = today.slice(0, 7);
  const earliestMonth = minDate ? minDate.slice(0, 7) : '';
  const selectable = (iso: string) =>
    mode === 'view'
      ? iso === today || recorded.has(iso)
      : iso < today && (!minDate || iso >= minDate);
  return (
    <div className="modal-backdrop" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <section
        className="modal calendar-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'view' ? 'เลือกวันที่ที่บันทึกแล้ว' : 'เพิ่มบันทึกย้อนหลัง'}
      >
        <div className="section-heading">
          <h2>{mode === 'view' ? 'เลือกวันที่ที่บันทึกแล้ว' : 'เพิ่มบันทึกย้อนหลัง'}</h2>
          <button type="button" autoFocus className="secondary" onClick={onClose}>
            ปิด
          </button>
        </div>
        <div className="padded content-stack">
          <p className="calendar-hint" role="note">
            {mode === 'view'
              ? 'เลือกดูวันที่ที่มีรายการ (มีจุด) วันที่ยังไม่บันทึกและวันข้างหน้าเลือกไม่ได้'
              : minDate
                ? `เลือกวันที่ย้อนหลังตั้งแต่ ${displayDate(minDate)} ถึงเมื่อวาน วันนี้และวันข้างหน้าเลือกไม่ได้`
                : 'เลือกวันที่ย้อนหลัง (ถึงเมื่อวาน) วันนี้และวันข้างหน้าเลือกไม่ได้'}
          </p>
          <div className="calendar-nav">
            <button
              type="button"
              aria-label="เดือนก่อนหน้า"
              disabled={Boolean(earliestMonth) && month <= earliestMonth}
              onClick={() =>
                setMonth(
                  monthNumber === 1
                    ? `${year - 1}-12`
                    : `${year}-${String(monthNumber - 1).padStart(2, '0')}`,
                )
              }
            >
              ‹
            </button>
            <strong aria-live="polite" data-month={month}>
              {monthTitle(year, monthNumber - 1)}
            </strong>
            <button
              type="button"
              aria-label="เดือนถัดไป"
              disabled={month >= thisMonth}
              onClick={() =>
                setMonth(
                  monthNumber === 12
                    ? `${year + 1}-01`
                    : `${year}-${String(monthNumber + 1).padStart(2, '0')}`,
                )
              }
            >
              ›
            </button>
          </div>
          <div
            className="calendar-grid"
            role="group"
            aria-label={`ปฏิทิน ${monthTitle(year, monthNumber - 1)}`}
          >
            {weekdays.map((weekday) => (
              <span className="calendar-weekday" key={weekday} aria-hidden="true">
                {weekday}
              </span>
            ))}
            {Array.from({ length: lead }, (_, index) => (
              <span key={`blank-${index}`} />
            ))}
            {days.map(({ iso, day }) => {
              const hasTrips = recorded.has(iso);
              return (
                <button
                  type="button"
                  key={iso}
                  className={'calendar-day' + (hasTrips ? ' has-trips' : '')}
                  aria-label={`${displayDate(iso)}${hasTrips ? ' · มีรายการบันทึก' : ''}`}
                  aria-current={iso === date ? 'date' : undefined}
                  disabled={!selectable(iso)}
                  onClick={() => onPick(iso)}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <p className="calendar-legend">
            <span className="calendar-dot" aria-hidden="true" />{' '}
            วันที่มีรายการบันทึกเที่ยวดินของโครงการนี้
          </p>
        </div>
      </section>
    </div>
  );
}
