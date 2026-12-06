export const SPONSOR_ROSTER_LEVELS=['MLB','AAA','AA','A+','A','ROOKIE'] as const;
export type SponsorRosterLevel=typeof SPONSOR_ROSTER_LEVELS[number];
export type SponsorRosterPlayer={id:string;name:string;team:string;school:string;href:string;playerId:string;yatId:string;schoolId:string;displayName:string;firstName:string;lastName:string;slug:string;schoolName:string;city:string;state:string;micrositeUrl:string;currentTeamName:string;statusLabel:string;crestUrl:string;headshotSources:string[]};
export type SponsorRoster=Record<SponsorRosterLevel,SponsorRosterPlayer[]>;

export type SponsorFunFact={player:string;other:string;school:string;schoolId:string;schoolUrl:string};
export type SponsorNextGame={date:string;timeUtc:string|null;opponent:string;home:boolean;springTraining:boolean};
export type SponsorAffiliate={id:number;name:string;logoUrl:string|null;nextGame:SponsorNextGame|null;destinationUrl?:string;destinationLabel?:'BUY TICKETS'|'TICKETS & SCHEDULE'|'VIEW SCHEDULE'};
export type SponsorAffiliates=Record<SponsorRosterLevel,SponsorAffiliate[]>;
export type SponsorRosterPayload={roster:SponsorRoster;fact:SponsorFunFact|null;affiliates:SponsorAffiliates};
