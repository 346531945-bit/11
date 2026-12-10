import React from 'react';
import { Building, Globe, Users } from 'lucide-react';

import { ItemPill } from '@client/src/components/business-ui/entity-combobox/item-pill';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@client/src/components/ui/hover-card';
import { Badge } from '@client/src/components/ui/badge';
import type {
  ForceRoleDTO,
  RoleMemberSpecialScope,
} from '@shared/api.interface';
import { ROLE_MEMBER_SPECIAL_SCOPE_LABELS } from '@shared/api.interface';

const SCOPE_ICONS: Record<RoleMemberSpecialScope, React.ReactNode> = {
  all_employees: <Building className="size-3.5" />,
  internet_public: <Globe className="size-3.5" />,
  app_developers: <Users className="size-3.5" />,
};

interface MemberSummaryProps {
  role: ForceRoleDTO;
  maxVisible?: number;
}

const MemberSummary: React.FC<MemberSummaryProps> = ({
  role,
  maxVisible = 3,
}) => {
  const { specialScopes, members, memberCount } = role;

  // Build display list from special scopes + members
  const displayItems: React.ReactNode[] = [];
  const hoverItems: React.ReactNode[] = [];

  // Special scope pills
  for (const scope of specialScopes) {
    const pill = (
      <ItemPill
        key={scope}
        label={ROLE_MEMBER_SPECIAL_SCOPE_LABELS[scope]}
        avatar={
          <div className="flex items-center justify-center size-5 rounded-full bg-primary/10 text-primary">
            {SCOPE_ICONS[scope]}
          </div>
        }
        size="small"
        disabled
        className="!opacity-100 !cursor-default"
      />
    );
    displayItems.push(pill);
    hoverItems.push(pill);
  }

  // Convert members to flat list of items for rendering
  const memberPills: React.ReactNode[] = [];
  for (const m of members) {
    if (m.type === 'user') {
      // For users, show count badge since we only have IDs
      if (m.ids.length > 0) {
        memberPills.push(
          <ItemPill
            key="users-summary"
            label={`${m.ids.length} 位用户`}
            size="small"
            disabled
            className="!opacity-100 !cursor-default"
          />,
        );
      }
    } else if (m.type === 'department') {
      for (let i = 0; i < m.ids.length; i++) {
        memberPills.push(
          <ItemPill
            key={`dept-${m.ids[i]}`}
            label={m.names[i] || m.ids[i]}
            size="small"
            disabled
            className="!opacity-100 !cursor-default"
          />,
        );
      }
    } else if (m.type === 'chat') {
      for (let i = 0; i < m.ids.length; i++) {
        memberPills.push(
          <ItemPill
            key={`chat-${m.ids[i]}`}
            label={m.names[i] || m.ids[i]}
            avatarUrl={m.avatars[i]}
            size="small"
            disabled
            className="!opacity-100 !cursor-default"
          />,
        );
      }
    }
  }

  hoverItems.push(...memberPills);

  // How many visible pills?
  const visiblePills: React.ReactNode[] = [];
  const allPills = [...displayItems, ...memberPills];
  const remaining = allPills.length - maxVisible;

  for (let i = 0; i < Math.min(maxVisible, allPills.length); i++) {
    visiblePills.push(allPills[i]);
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap max-w-[320px]">
      {visiblePills}
      {remaining > 0 && (
        <HoverCard>
          <HoverCardTrigger asChild>
            <Badge variant="outline" className="cursor-help">
              +{remaining}
            </Badge>
          </HoverCardTrigger>
          <HoverCardContent
            className="w-72 max-h-64 overflow-y-auto"
            align="start"
          >
            <div className="flex flex-wrap gap-1.5">
              {hoverItems}
            </div>
            {memberCount > 0 && (
              <div className="mt-3 pt-2 border-t border-border text-xs text-muted-foreground">
                共 {memberCount} 位成员
              </div>
            )}
          </HoverCardContent>
        </HoverCard>
      )}
      {allPills.length === 0 && (
        <span className="text-xs text-muted-foreground">暂无成员</span>
      )}
    </div>
  );
};

export default MemberSummary;
