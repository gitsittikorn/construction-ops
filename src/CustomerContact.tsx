import type { Project } from './models';

/** Tap a number to call. Renders nothing when no contact was entered. */
export default function CustomerContact({ project }: { project: Project }) {
  const phones = [project.customerPhone, project.customerPhone2].filter(Boolean) as string[];
  if (!phones.length && !project.customerLine) return null;
  return (
    <p className="customer-contact">
      {phones.map((phone, index) => (
        <a key={index} href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
          โทร {phone}
        </a>
      ))}
      {project.customerLine && <span>LINE: {project.customerLine}</span>}
    </p>
  );
}
