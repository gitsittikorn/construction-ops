import { Fragment } from 'react';
import { cellText, type PivotBlock, type PivotRow, type TripReport } from './teamReport';

function rows(items: PivotRow[], block: PivotBlock, sticky: boolean, className = '') {
  return items.map((row, index) => {
    let column = 0;
    return (
      <tr key={`${className}${index}`} className={className}>
        {row.map((cell) => {
          const at = column;
          column += cell.span ?? 1;
          // The total label spans the vehicle columns. It is split so the words stay pinned
          // above the row number and plate however far the dates are scrolled.
          if (cell.span)
            return (
              <Fragment key={at}>
                <td className="pin foot-label" colSpan={2}>
                  {cell.v}
                </td>
                <td className="pin foot-rest" colSpan={cell.span - 2} />
              </Fragment>
            );
          const classes = [
            typeof cell.v === 'number' ? 'num' : '',
            sticky && at === block.totalColumn ? 'total' : '',
            cell.tone === 'money' ? 'money' : '',
            sticky && at < 4 ? `pin pin-${at}` : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <td key={at} className={classes}>
              {cellText(cell.v)}
            </td>
          );
        })}
      </tr>
    );
  });
}

function Block({ block, pinned }: { block: PivotBlock; pinned: boolean }) {
  return (
    <section className="trip-block" aria-label={block.title}>
      <h3>{block.title}</h3>
      <div
        className="table-scroll trip-scroll"
        role="region"
        aria-label={`ตารางรายงาน ${block.title} เลื่อนดูคอลัมน์เพิ่มเติม`}
        tabIndex={0}
      >
        <table className="trip-table">
          <thead>
            <tr>
              {block.head.map((label, column) => (
                <th
                  key={column}
                  scope="col"
                  className={[
                    column === block.totalColumn ? 'total' : '',
                    pinned && column < 4 ? `pin pin-${column}` : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{rows(block.body, block, pinned)}</tbody>
          <tfoot>{rows(block.foot, block, pinned)}</tfoot>
        </table>
      </div>
      {block.summary.length > 0 && (
        <div
          className="table-scroll trip-pay"
          role="region"
          aria-label={`ยอดจ่ายรายวัน ${block.title}`}
          tabIndex={0}
        >
          <table className="trip-table">
            <tbody>{rows(block.summary, block, false)}</tbody>
          </table>
        </div>
      )}
      {block.notes.length > 0 && (
        <details className="explanation">
          <summary>รายละเอียดเรตและเที่ยวที่ต้องตรวจ</summary>
          {block.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </details>
      )}
    </section>
  );
}

export default function TripReportView({ report, title }: { report: TripReport; title: string }) {
  return (
    <>
      <div
        className={`report-summary trip-summary${report.money ? ' with-money' : ''}`}
        aria-label="ยอดสรุปรายงาน"
      >
        {[
          ['จำนวนทีม', report.teamCount, 'ทีม'],
          ['จำนวนรถ', report.truckCount, 'คัน'],
          ['จำนวนเที่ยวทั้งหมด', report.trips, 'เที่ยว'],
          ...(report.money
            ? [
                [
                  'ยอดค่าเที่ยวทั้งหมด',
                  report.amount ?? 'ยังไม่กำหนด',
                  report.amount === null ? '' : 'บาท',
                ] as const,
              ]
            : []),
        ].map(([label, value, unit]) => (
          <article key={label}>
            <span>{label}</span>
            <strong>
              {cellText(value as string | number)} <small>{unit}</small>
            </strong>
          </article>
        ))}
      </div>
      <h3 className="trip-project">{title}</h3>
      {report.warnings.map((warning) => (
        <p key={warning} className="trip-warning" role="note">
          {warning}
        </p>
      ))}
      {!report.teams.length && (
        <p className="empty-results">
          ยังไม่พบรายการในช่วงที่เลือก ลองเปลี่ยนวันที่หรือกดล้างตัวกรองรายงาน
        </p>
      )}
      {report.teams.map((block) => (
        <Block key={block.title} block={block} pinned />
      ))}
      {report.grand && <Block block={report.grand} pinned={false} />}
    </>
  );
}
