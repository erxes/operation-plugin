import type { PluginTranslations } from '@erxes/core-contract';

/**
 * The manifest's `translations`: the words core shows for Operation (its title, its record types
 * and their tabs, its timelines and activity labels, its tabs on customers and companies and its
 * property limits) in Mongolian, keyed by the English text, in the words Operation's UI uses.
 */
export const TRANSLATIONS = {
  mn: {
    Operation: 'Үйл ажиллагаа',
    Task: 'Даалгавар',
    Tasks: 'Даалгаврууд',
    Project: 'Төсөл',
    Projects: 'Төслүүд',
    Cycle: 'Мөчлөг',
    Request: 'Хүсэлт',
    'Triage request': 'Хүсэлт',
    Teams: 'Багууд',
    Milestones: 'Үе шатууд',
    Progress: 'Явц',
    Report: 'Тайлан',
    'Task created': 'Даалгавар үүссэн',
    'Task changed': 'Даалгавар өөрчлөгдсөн',
    'Status changed': 'Төлөв өөрчлөгдсөн',
    'Task completed': 'Даалгавар дууссан',
    Assigned: 'Оноогдсон',
    Unassigned: 'Хариуцагч хасагдсан',
    Linked: 'Холбогдсон',
    'Converted to a project': 'Төсөл болсон',
    'Project started': 'Төсөл эхэлсэн',
    'Project changed': 'Төсөл өөрчлөгдсөн',
    'Project completed': 'Төсөл дууссан',
    'Milestone added': 'Үе шат нэмэгдсэн',
    'Milestone removed': 'Үе шат хасагдсан',
    'Milestone reached': 'Үе шат биелсэн',
    'Cycle created': 'Мөчлөг үүссэн',
    'Cycle changed': 'Мөчлөг өөрчлөгдсөн',
    'Cycle ended': 'Мөчлөг дууссан',
    'Request sent': 'Хүсэлт илгээсэн',
    'Request changed': 'Хүсэлт өөрчлөгдсөн',
    'Request declined': 'Хүсэлтээс татгалзсан',
    'Request accepted': 'Хүсэлт хүлээн авсан',
    'Linked on GitHub': 'GitHub-д холбогдсон',
    'Connect Discord and choose the channels teams post to':
      'Discord холбож, багуудын мэдэгдэл илгээх сувгийг сонгох',
    'I am asked to link my Discord account': 'Discord бүртгэлээ холбохыг надаас хүссэн',
    'Tasks & triages': 'Даалгавар ба хүсэлт',
    'Task connection': 'Даалгаврын холбоос',
    'Project connection': 'Төслийн холбоос',
    'Connect task': 'Даалгавар холбох',
    'Connect project': 'Төсөл холбох',
  },
} satisfies PluginTranslations;
