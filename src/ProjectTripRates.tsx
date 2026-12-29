import { useRef, useState } from 'react';
import SearchableSelect from './SearchableSelect';
import type { Data, Project } from './models';
import type { FinanceRate } from './financeModels';
import { addFinanceRate, financeRecords, financeVersion, parseBaht, baht } from './finance';
import { workDate, displayDate, workTimestamp } from './domain';
import { connectionMessage } from './async';

const blank = () => ({ partyId: '', effectiveFrom: workDate(), amount: '', reason: '' });

/** Truck pay per trip of one project, stored as ordinary finance rate revisions. */
export default function ProjectTripRates({
  data,
  project,
  owner,
  onChange,
}: {
  data: Data;
  project: Project;
  owner: string;
  onChange: (make: (previous: Data) => Data) => Promise<void>;
}) {
  const [form, setForm] = useState(blank),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const locked = useRef(false);
  const canEdit = project.status === 'active';
  const version = financeVersion(data, project.id);
  const rates = financeRecords(data, project.id)
    .flatMap((record) =>
      record.body.kind === 'rate' && record.body.entry.side === 'truck' ? [record.body.entry] : [],
    )
    .sort(
      (a, b) =>
        a.partyId.localeCompare(b.partyId) ||
        b.effectiveFrom.localeCompare(a.effectiveFrom) ||
        b.revision - a.revision,
    );
  const replaced = (rate: FinanceRate) =>
    rates.some(
      (other) =>
        other.partyId === rate.partyId &&
        other.effectiveFrom === rate.effectiveFrom &&
        other.revision > rate.revision,
    );
  const truckName = (id: string) => {
    if (!id) return 'ทุกคัน (เรตทั่วไป)';
    const truck = data.masters.find((item) => item.id === id);
    return truck ? [truck.name, truck.province].filter(Boolean).join(' · ') : id;
  };
  const set = (key: keyof ReturnType<typeof blank>, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setNotice('');
  };
  async function save() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const input = {
        side: 'truck' as const,
        unit: 'trip' as const,
        partyId: form.partyId,
        effectiveFrom: form.effectiveFrom,
        satang: parseBaht(form.amount),
        reason: form.reason,
      };
      await onChange((previous) => addFinanceRate(previous, project.id, version, input, owner));
      setForm(blank());
      setNotice('บันทึกค่าเที่ยวในเครื่องแล้ว รอซิงก์ตามสถานะ Cloud');
    } catch (error) {
      setError(connectionMessage(error));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="project-rates" aria-label="กำหนดค่าเที่ยวรถ">
      <h3>กำหนดค่าเที่ยวรถ</h3>
      <p>
        ราคามีผลตั้งแต่วันที่เริ่มใช้จนกว่าจะมีเรตใหม่ เรตเฉพาะรถมาก่อนเรตทั่วไป การแก้ราคาของรถ
        และวันเริ่มใช้เดิมจะเก็บเป็นฉบับใหม่พร้อมเหตุผล
      </p>
      {!canEdit && <p role="note">โครงการไม่ได้อยู่ในสถานะดำเนินการ ดูเรตได้อย่างเดียว</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy || !canEdit}>
          <label className="field">
            รถที่ใช้ราคานี้
            <SearchableSelect
              aria-label="รถที่ใช้ค่าเที่ยว"
              value={form.partyId}
              onChange={(event) => set('partyId', event.target.value)}
            >
              <option value="">ทุกคัน (เรตทั่วไป)</option>
              {data.masters
                .filter((item) => item.kind === 'truck')
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {truckName(item.id)}
                  </option>
                ))}
            </SearchableSelect>
          </label>
          <label className="field">
            วันที่เริ่มใช้ราคา
            <input
              aria-label="วันที่เริ่มใช้ค่าเที่ยว"
              type="date"
              required
              value={form.effectiveFrom}
              onChange={(event) => set('effectiveFrom', event.target.value)}
            />
          </label>
          <label className="field">
            ค่าเที่ยว (บาท/เที่ยว)
            <input
              aria-label="ค่าเที่ยว บาทต่อเที่ยว"
              type="text"
              inputMode="decimal"
              required
              placeholder="0.00"
              value={form.amount}
              onChange={(event) => set('amount', event.target.value)}
            />
          </label>
          <label className="field">
            เหตุผล
            <input
              aria-label="เหตุผลค่าเที่ยว"
              required
              maxLength={500}
              value={form.reason}
              onChange={(event) => set('reason', event.target.value)}
            />
          </label>
          <button className="primary">บันทึกค่าเที่ยว</button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <h4>ประวัติการเปลี่ยนแปลงราคา {rates.length} ฉบับ</h4>
      {!rates.length ? (
        <p>ยังไม่กำหนดค่าเที่ยว</p>
      ) : (
        <div className="table-scroll" role="region" aria-label="ประวัติค่าเที่ยวรถ" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>รถ</th>
                <th>เริ่มใช้</th>
                <th>บาท</th>
                <th>หน่วย</th>
                <th>ฉบับ</th>
                <th>เหตุผล</th>
                <th>บันทึกเมื่อ</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((rate) => (
                <tr key={rate.id}>
                  <td>{truckName(rate.partyId)}</td>
                  <td>{displayDate(rate.effectiveFrom)}</td>
                  <td>{baht(rate.satang)}</td>
                  <td>{rate.unit === 'trip' ? 'บาท/เที่ยว' : 'บาท/m³'}</td>
                  <td>
                    {rate.revision}
                    {replaced(rate) ? ' (ถูกแทนที่)' : ''}
                  </td>
                  <td>{rate.reason}</td>
                  <td>{workTimestamp(rate.at)}</td>
                  <td>
                    {!replaced(rate) && (
                      <button
                        type="button"
                        disabled={busy || !canEdit}
                        aria-label={`แก้ไขเรต ${truckName(rate.partyId)} ${rate.effectiveFrom}`}
                        onClick={() => {
                          setForm({
                            partyId: rate.partyId,
                            effectiveFrom: rate.effectiveFrom,
                            amount:
                              rate.unit === 'trip' ? baht(rate.satang).replaceAll(',', '') : '',
                            reason: '',
                          });
                          setError('');
                          setNotice('');
                        }}
                      >
                        แก้ไขราคา
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
