import { BarChart3, Database, FolderOpen, Settings, Truck } from 'lucide-react';
import { mainMenu, subTitles } from './navigation';

const icons = {
  record: Truck,
  projects: FolderOpen,
  masters: Database,
  reports: BarChart3,
  settings: Settings,
};

export default function SideNav({
  page,
  pending,
  attention,
  onNavigate,
}: {
  page: string;
  pending: number;
  attention: boolean;
  onNavigate: (page: string) => void;
}) {
  const warning = (
    <span
      id="sync-attention"
      className="nav-error-dot"
      role="status"
      aria-label="มีปัญหาการซิงก์หรือข้อมูลที่ต้องตรวจสอบ"
      title="มีปัญหาการซิงก์หรือข้อมูลที่ต้องตรวจสอบ"
    />
  );
  return (
    <nav aria-label="เมนูหลัก">
      {mainMenu.map(({ id, title, pages }) => {
        const Icon = icons[id];
        const open = (pages as readonly string[]).includes(page);
        return (
          <div className="nav-item" key={id}>
            <button
              aria-label={title}
              aria-current={page === id ? 'page' : undefined}
              aria-expanded={pages.length > 1 ? open : undefined}
              aria-describedby={
                id === 'settings' && attention && !open ? 'sync-attention' : undefined
              }
              className={open ? 'selected' : ''}
              onClick={() => onNavigate(id)}
            >
              <Icon size={19} aria-hidden="true" />
              <span className="nav-label">{title}</span>
              {id === 'record' && pending > 0 && <span className="nav-count">{pending}</span>}
              {id === 'settings' && attention && !open && warning}
            </button>
            {open && pages.length > 1 && (
              <div className="nav-sub">
                {pages.map((sub) => (
                  <button
                    key={sub}
                    // The first sub page shares its name with the main menu otherwise.
                    aria-label={subTitles[sub]}
                    aria-current={page === sub ? 'page' : undefined}
                    aria-describedby={sub === 'sync' && attention ? 'sync-attention' : undefined}
                    onClick={() => onNavigate(sub)}
                  >
                    <span className="nav-label">{subTitles[sub]}</span>
                    {sub === 'sync' && attention && warning}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
