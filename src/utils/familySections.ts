import type { FamilyMember, FamilySectionGroup, WeddingProject } from '../types/wedding.ts';

export const RELATION_PRESETS = [
  'दादा जी',
  'दादी जी',
  'नाना जी',
  'नानी जी',
  'पिता जी',
  'माता जी',
  'ताऊ जी',
  'ताई जी',
  'चाचा जी',
  'चाची जी',
  'मामा जी',
  'मामी जी',
  'बुआ जी',
  'फूफा जी',
  'मौसा जी',
  'मौसी जी',
  'भाई',
  'भाभी',
  'बहन',
  'जीजा जी',
  'विनीत',
  'स्वागतकर्ता',
  'स्वागताकांक्षी',
  'स्वागत उत्सव',
  'ननिहाल पक्ष',
  'दर्शनाभिलाषी',
  'बाल आग्रह',
  'समस्त परिवार',
  'प्रतिष्ठान',
];

export interface FamilySectionPreset {
  title: string;
  subtitle: string;
  defaultMembers: FamilyMember[];
}

export const FAMILY_SECTION_PRESETS: FamilySectionPreset[] = [
  {
    title: 'विनीत',
    subtitle: 'विनीत एवं सादर आमंत्रक परिवारजन',
    defaultMembers: [{ relation: 'विनीत', name: 'परिवार का नाम' }],
  },
  {
    title: 'स्वागत उत्सव',
    subtitle: 'स्वागत एवं सत्कार हेतु आत्मीयजन',
    defaultMembers: [{ relation: 'स्वागत उत्सव', name: 'समस्त परिवारजन' }],
  },
  {
    title: 'स्वागताकांक्षी',
    subtitle: 'आपका हार्दिक स्वागत करने वाले परिजन',
    defaultMembers: [{ relation: 'स्वागताकांक्षी', name: 'समस्त परिवार एवं मित्रगण' }],
  },
  {
    title: 'ननिहाल पक्ष',
    subtitle: 'नाना-नानी, मामा-मामी एवं ननिहाल परिवार',
    defaultMembers: [
      { relation: 'नाना जी', name: 'श्री नाना जी का नाम' },
      { relation: 'मामा जी', name: 'श्री मामा जी का नाम' },
    ],
  },
  {
    title: 'दर्शनाभिलाषी',
    subtitle: 'आत्मीय मित्रगण एवं शुभचिंतक',
    defaultMembers: [{ relation: 'दर्शनाभिलाषी', name: 'समस्त मित्रगण एवं परिवार' }],
  },
  {
    title: 'बाल आग्रह',
    subtitle: 'नन्हे मुन्ने — शादी में जलूल-जलूल आना',
    defaultMembers: [{ relation: 'बाल आग्रह', name: 'घर के सभी नन्हे मुन्ने' }],
  },
  {
    title: 'वर पक्ष',
    subtitle: 'वर पक्ष के आत्मीयजन एवं परिजन',
    defaultMembers: [
      { relation: 'पिता जी', name: 'वर के पिता जी' },
      { relation: 'माता जी', name: 'वर की माता जी' },
    ],
  },
  {
    title: 'कन्या पक्ष',
    subtitle: 'कन्या पक्ष के आत्मीयजन एवं परिजन',
    defaultMembers: [
      { relation: 'पिता जी', name: 'कन्या के पिता जी' },
      { relation: 'माता जी', name: 'कन्या की माता जी' },
    ],
  },
  {
    title: 'प्रतिष्ठान / विशेष आमंत्रण',
    subtitle: 'व्यापारिक प्रतिष्ठान एवं विशेष अतिथि',
    defaultMembers: [{ relation: 'प्रतिष्ठान', name: 'प्रतिष्ठान का नाम' }],
  },
];

export function resolveFamilySections(project: WeddingProject): FamilySectionGroup[] {
  if (Array.isArray(project.familySections) && project.familySections.length > 0) {
    return project.familySections.map((sec, idx) => ({
      id: sec.id || `fam-${idx + 1}`,
      title: sec.title || `भाग ${idx + 1}`,
      subtitle: sec.subtitle || '',
      members: Array.isArray(sec.members) ? sec.members : [],
    }));
  }

  return [
    {
      id: 'var-paksh',
      title: project.varPakshTitle || 'वर पक्ष',
      subtitle:
        project.varPakshSubtitle || `${project.groomName} पक्ष के आत्मीयजन एवं परिजन`,
      members:
        project.varPaksh && project.varPaksh.length > 0
          ? project.varPaksh
          : [
              { relation: 'पिता जी', name: 'वर के पिता जी' },
              { relation: 'माता जी', name: 'वर की माता जी' },
            ],
    },
    {
      id: 'kanya-paksh',
      title: project.kanyaPakshTitle || 'कन्या पक्ष',
      subtitle:
        project.kanyaPakshSubtitle || `${project.brideName} पक्ष के आत्मीयजन एवं परिजन`,
      members:
        project.kanyaPaksh && project.kanyaPaksh.length > 0
          ? project.kanyaPaksh
          : [
              { relation: 'पिता जी', name: 'कन्या के पिता जी' },
              { relation: 'माता जी', name: 'कन्या की माता जी' },
            ],
    },
    {
      id: 'snehi-paksh',
      title: project.snehiPakshTitle || 'दर्शनाभिलाषी एवं बाल आग्रह',
      subtitle:
        project.snehiPakshSubtitle || 'स्वागताकांक्षी, मित्रगण एवं नन्हे मुन्ने',
      members:
        project.snehiPaksh && project.snehiPaksh.length > 0
          ? project.snehiPaksh
          : [
              {
                relation: 'स्वागताकांक्षी',
                name: `समस्त ${project.groomName} एवं ${project.brideName} परिवार`,
              },
              {
                relation: 'बाल आग्रह',
                name: 'शादी में जलूल-जलूल आना',
              },
            ],
    },
  ];
}
