export const SPONSOR_ROSTER_LEVELS=['MLB','AAA','AA','A+','A','ROOKIE'] as const;
export type SponsorRosterLevel=typeof SPONSOR_ROSTER_LEVELS[number];
export type SponsorRosterPlayer={id:string;name:string;team:string;school:string;href:string};
export type SponsorRoster=Record<SponsorRosterLevel,SponsorRosterPlayer[]>;
