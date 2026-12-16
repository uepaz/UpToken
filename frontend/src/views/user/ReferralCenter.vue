<template>
  <div class="w-full max-w-[1360px] space-y-6 pb-8">
    <div>
      <h1 class="text-2xl font-semibold text-foreground">
        {{ t('nav.myReferral') }}
      </h1>
      <p class="mt-1 text-sm text-muted-foreground">
        {{ t('ui.shareYourInviteLinkToInviteFriendsToSignUp') }}
      </p>
    </div>

    <Card
      v-if="loading"
      class="flex items-center gap-3 p-6 text-sm text-muted-foreground"
      role="status"
    >
      <Loader2
        class="h-4 w-4 animate-spin"
        aria-hidden="true"
      /> {{ t('site.privacy.loading') }}
    </Card>

    <template v-else-if="dashboard">
      <!-- 顶部两张卡片合并为一行 -->
      <div class="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
        <!-- 左侧：邀请好友 -->
        <Card class="flex flex-col justify-between overflow-hidden xl:col-span-6">
          <div class="flex-1 space-y-5 p-5 sm:p-6">
            <div class="flex items-start gap-3">
              <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Gift
                  class="h-5 w-5"
                  aria-hidden="true"
                />
              </div>
              <div class="min-w-0">
                <h2 class="text-lg font-semibold">
                  {{ t('ui.inviteFriends') }}
                </h2>
                <p class="mt-1 text-sm text-muted-foreground">
                  {{ t('ui.sendThisLinkToFriendsYourInviteCodeIsIncluded') }}
                </p>
              </div>
            </div>

            <div>
              <Label for="referral-invitation-link">{{ t('ui.inviteLink') }}</Label>
              <div class="mt-2 flex min-w-0 flex-col gap-3 sm:flex-row">
                <Input
                  id="referral-invitation-link"
                  :model-value="invitationLink"
                  readonly
                  class="min-w-0 font-mono text-sm sm:flex-1"
                  @focus="selectInvitationLink"
                />
                <Button
                  type="button"
                  class="shrink-0 gap-2"
                  @click="copyToClipboard(invitationLink)"
                >
                  <Copy
                    class="h-4 w-4"
                    aria-hidden="true"
                  /> {{ t('ui.copyInviteLink') }}
                </Button>
              </div>
            </div>
          </div>

          <div class="flex min-h-[48px] flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/60 bg-muted/30 px-5 py-3 sm:px-6">
            <span class="text-xs text-muted-foreground">{{ t('auth.register.inviteCodeLabel') }}</span>
            <code class="break-all font-mono text-sm font-semibold tracking-wide">{{ dashboard.invite_code }}</code>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-8 gap-1.5 px-2.5 text-xs"
              @click="copyToClipboard(dashboard.invite_code)"
            >
              <Copy
                class="h-3.5 w-3.5"
                aria-hidden="true"
              /> {{ t('ui.copyInviteCode') }}
            </Button>
            <span class="text-xs text-muted-foreground">{{ t('ui.yourInviteCodeIsIncludedInTheLinkAbove') }}</span>
          </div>
        </Card>

        <!-- 右侧：邀请与返利总览 -->
        <Card class="flex flex-col justify-between overflow-hidden xl:col-span-6">
          <div class="flex flex-1 flex-col justify-between gap-5 p-5 sm:p-6">
            <div>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="text-lg font-semibold">
                  {{ t('ui.referralsAndRewards') }}
                </h2>
                <a
                  href="/dashboard/wallet"
                  class="inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline"
                  @click="openWalletCenter"
                >
                  <span>{{ t('referral.goToWallet') }}</span>
                  <ChevronRight
                    class="h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                </a>
              </div>
              <p class="mt-1 text-sm text-muted-foreground">
                {{ t('ui.eligibleRewardsAreCreditedToYourGiftBalanceAndCan') }}
              </p>
            </div>

            <dl class="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
              <div class="min-w-0">
                <dt class="text-xs text-muted-foreground">
                  {{ t('ui.totalReferrals') }}
                </dt>
                <dd class="mt-2 text-2xl font-semibold tabular-nums">
                  {{ dashboard.summary.total_invites }}
                </dd>
              </div>
              <div class="min-w-0">
                <dt class="text-xs text-muted-foreground">
                  {{ t('ui.effectiveReferrals') }}
                </dt>
                <dd class="mt-2 text-2xl font-semibold tabular-nums">
                  {{ dashboard.summary.effective_invites }}
                </dd>
              </div>
              <div class="min-w-0">
                <dt class="text-xs text-muted-foreground">
                  {{ t('ui.issuedRewards') }}
                </dt>
                <dd class="mt-2 break-all text-2xl font-semibold tabular-nums text-primary">
                  {{ formatUsd(dashboard.summary.paid_reward_usd) }}
                </dd>
              </div>
              <div class="min-w-0">
                <dt class="text-xs text-muted-foreground">
                  {{ t('ui.pendingRewards') }}
                </dt>
                <dd class="mt-2 break-all text-2xl font-semibold tabular-nums">
                  {{ formatUsd(dashboard.summary.pending_reward_usd) }}
                </dd>
              </div>
              <div class="min-w-0">
                <dt class="text-xs text-muted-foreground">
                  {{ t('ui.reversedRewards') }}
                </dt>
                <dd class="mt-2 break-all text-2xl font-semibold tabular-nums">
                  {{ formatUsd(dashboard.summary.reversed_reward_usd) }}
                </dd>
              </div>
            </dl>
          </div>

          <div class="flex min-h-[48px] items-center border-t border-border/60 bg-muted/30 px-5 py-3 text-xs text-muted-foreground sm:px-6">
            <p>{{ t('ui.effectiveReferralsInvitedUsersWhoHaveCompletedTheirFirstPayment') }}</p>
          </div>
        </Card>
      </div>

      <!-- 下方：邀请列表 & 返利明细 -->
      <TabsRoot
        :as="Card"
        :model-value="activeTab"
        activation-mode="manual"
        class="overflow-hidden"
        @update:model-value="switchTab"
      >
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 sm:px-6">
          <TabsList
            class="flex items-center gap-6 self-stretch"
            :aria-label="t('referral.tabs.ariaLabel')"
          >
            <TabsTrigger
              value="invites"
              class="relative inline-flex items-center gap-2 rounded-sm border-b-2 py-3.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              :class="activeTab === 'invites' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'"
              @click="switchTab('invites')"
            >
              <span>{{ t('referral.tabs.invites') }}</span>
              <span
                class="inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums"
                :class="activeTab === 'invites' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'"
              >
                {{ invitesBadgeCount }}
              </span>
            </TabsTrigger>
            <TabsTrigger
              ref="rewardsTab"
              value="rewards"
              class="relative inline-flex items-center gap-2 rounded-sm border-b-2 py-3.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              :class="activeTab === 'rewards' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'"
              @click="switchTab('rewards')"
            >
              <span>{{ t('referral.tabs.rewards') }}</span>
              <span
                v-if="rewardsBadgeCount !== null"
                class="inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums"
                :class="activeTab === 'rewards' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'"
              >
                {{ rewardsBadgeCount }}
              </span>
            </TabsTrigger>
          </TabsList>

          <div class="flex flex-wrap items-center gap-2 py-2.5">
            <span
              v-if="activeTab === 'rewards' && selectedInvitee"
              class="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary"
            >
              <span>{{ t('referral.filter.userChip', { name: selectedInvitee.name }) }}</span>
              <button
                type="button"
                class="inline-flex items-center justify-center rounded-full p-0.5 hover:bg-primary/15"
                :aria-label="t('referral.filter.clearUser')"
                @click="clearSelectedInvitee"
              >
                <X
                  class="h-3 w-3"
                  aria-hidden="true"
                />
              </button>
            </span>

            <div class="relative w-full sm:w-52">
              <Search
                class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                v-model="searchQuery"
                size="sm"
                class="h-9 pl-8 text-xs sm:text-sm"
                :placeholder="t('referral.searchInvitee')"
                :aria-label="t('referral.searchInvitee')"
                @keydown.enter="applyFilters"
              />
            </div>

            <Select
              v-if="activeTab === 'invites'"
              :model-value="inviteFirstPaidFilter"
              @update:model-value="handleInviteFirstPaidChange"
            >
              <SelectTrigger
                class="h-9 w-auto min-w-[144px] rounded-xl border-border/60 bg-card/80 px-3 text-xs shadow-none hover:border-border sm:text-sm"
                :aria-label="t('ui.firstPaymentStatus')"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {{ t('referral.filter.allFirstPaid') }}
                </SelectItem>
                <SelectItem value="true">
                  {{ t('referral.filter.firstPaid') }}
                </SelectItem>
                <SelectItem value="false">
                  {{ t('referral.filter.unpaid') }}
                </SelectItem>
              </SelectContent>
            </Select>

            <Select
              v-else
              :model-value="rewardStatusFilter"
              @update:model-value="handleRewardStatusChange"
            >
              <SelectTrigger
                class="h-9 w-auto min-w-[144px] rounded-xl border-border/60 bg-card/80 px-3 text-xs shadow-none hover:border-border sm:text-sm"
                :aria-label="t('referral.columns.rewardStatus')"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {{ t('referral.filter.allRewardStatus') }}
                </SelectItem>
                <SelectItem value="applied">
                  {{ t('referral.status.applied') }}
                </SelectItem>
                <SelectItem value="pending">
                  {{ t('referral.status.pending') }}
                </SelectItem>
                <SelectItem value="reversed">
                  {{ t('referral.status.reversed') }}
                </SelectItem>
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-9 w-9 shrink-0 p-0 text-muted-foreground"
              :aria-busy="activeListLoading"
              :aria-label="t('ui.refreshList')"
              @click="refreshActiveList"
            >
              <RefreshCw
                class="h-3.5 w-3.5"
                :class="{ 'animate-spin': activeListLoading }"
                aria-hidden="true"
              />
            </Button>
          </div>
        </div>

        <TabsContent
          v-for="tab in referralTabs"
          :key="tab"
          :value="tab"
          class="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <!-- 列表错误态 -->
          <div
            v-if="activeListError"
            role="alert"
            class="flex flex-wrap items-center justify-center gap-3 px-5 py-12 text-sm text-destructive"
          >
            <span>{{ activeListError }}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              @click="refreshActiveList"
            >
              {{ t('ui.reload') }}
            </Button>
          </div>

          <!-- 列表加载态 -->
          <div
            v-else-if="activeListLoading"
            role="status"
            class="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground"
          >
            <Loader2
              class="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
            <span>{{ t('site.privacy.loading') }}</span>
          </div>

          <!-- Tab 1: 邀请列表 -->
          <template v-else-if="tab === 'invites'">
            <div
              v-if="invites.length === 0"
              class="flex flex-col items-center gap-2.5 px-5 py-14 text-center"
            >
              <span class="flex h-11 w-11 items-center justify-center rounded-2xl bg-muted/60 text-muted-foreground">
                <Users
                  class="h-5 w-5"
                  aria-hidden="true"
                />
              </span>
              <p class="text-sm font-medium text-foreground">
                {{ hasInviteFilters ? t('referral.empty.noMatchingInvites') : t('ui.noReferralsYet') }}
              </p>
              <p class="max-w-md text-xs leading-relaxed text-muted-foreground">
                {{ hasInviteFilters ? t('referral.empty.noMatchingInvitesDesc') : t('referral.empty.noInvitesDesc') }}
              </p>
            </div>

            <template v-else>
              <div class="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow class="bg-muted/25 hover:bg-muted/25">
                      <TableHead class="pl-6">
                        {{ t('referral.columns.invitee') }}
                      </TableHead>
                      <TableHead>
                        {{ t('referral.columns.registeredAt') }}
                      </TableHead>
                      <TableHead>
                        {{ t('referral.columns.firstPaidStatus') }}
                      </TableHead>
                      <TableHead class="text-right">
                        {{ t('referral.columns.rewardAmount') }}
                      </TableHead>
                      <TableHead class="pr-6 text-right">
                        {{ t('referral.columns.actions') }}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow
                      v-for="item in invites"
                      :key="item.id"
                    >
                      <TableCell class="py-3.5 pl-6">
                        <div class="flex items-center gap-2.5">
                          <span
                            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                            :class="item.first_paid ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'"
                            aria-hidden="true"
                          >
                            {{ userInitial(displayInviteeName(item.invitee_username)) }}
                          </span>
                          <div class="min-w-0">
                            <p class="truncate font-medium text-foreground">
                              {{ displayInviteeName(item.invitee_username) }}
                            </p>
                            <p
                              v-if="item.invitee_email_masked"
                              class="truncate text-xs text-muted-foreground"
                            >
                              {{ item.invitee_email_masked }}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell class="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {{ formatTimestamp(item.created_at_unix_secs) }}
                      </TableCell>
                      <TableCell>
                        <Badge :variant="item.first_paid ? 'success' : 'secondary'">
                          {{ item.first_paid ? t('referral.filter.firstPaid') : t('referral.filter.unpaid') }}
                        </Badge>
                        <p
                          v-if="item.first_paid && item.first_paid_at_unix_secs"
                          class="mt-1 text-xs text-muted-foreground tabular-nums"
                        >
                          {{ formatTimestamp(item.first_paid_at_unix_secs) }}
                        </p>
                      </TableCell>
                      <TableCell class="text-right tabular-nums">
                        <p
                          class="font-semibold"
                          :class="item.paid_reward_usd > 0 ? 'text-primary' : 'text-muted-foreground'"
                        >
                          {{ formatUsd(item.paid_reward_usd) }}
                        </p>
                        <p
                          v-if="item.pending_reward_usd > 0"
                          class="mt-0.5 text-xs text-muted-foreground tabular-nums"
                        >
                          {{ t('referral.pendingHint', { amount: formatUsd(item.pending_reward_usd) }) }}
                        </p>
                      </TableCell>
                      <TableCell class="pr-6 text-right">
                        <Button
                          v-if="item.reward_count > 0"
                          type="button"
                          variant="ghost"
                          size="sm"
                          class="h-8 gap-0.5 px-2 text-xs text-primary"
                          @click="openInviteeRewards(item)"
                        >
                          <span>{{ t('referral.detailCount', { count: item.reward_count }) }}</span>
                          <ChevronRight
                            class="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </Button>
                        <span
                          v-else
                          class="text-xs text-muted-foreground"
                        >
                          {{ t('referral.noRewardsForInvitee') }}
                        </span>
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>

              <!-- 移动端邀请卡片 -->
              <div class="divide-y divide-border/60 md:hidden">
                <article
                  v-for="item in invites"
                  :key="item.id"
                  class="space-y-3 p-4"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex min-w-0 items-center gap-2.5">
                      <span
                        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                        :class="item.first_paid ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'"
                        aria-hidden="true"
                      >
                        {{ userInitial(displayInviteeName(item.invitee_username)) }}
                      </span>
                      <div class="min-w-0">
                        <p class="truncate text-sm font-medium text-foreground">
                          {{ displayInviteeName(item.invitee_username) }}
                        </p>
                        <p class="text-xs text-muted-foreground tabular-nums">
                          {{ t('referral.registeredOn', { time: formatTimestamp(item.created_at_unix_secs) }) }}
                        </p>
                      </div>
                    </div>
                    <Badge
                      class="shrink-0"
                      :variant="item.first_paid ? 'success' : 'secondary'"
                    >
                      {{ item.first_paid ? t('referral.filter.firstPaid') : t('referral.filter.unpaid') }}
                    </Badge>
                  </div>

                  <div class="flex items-center justify-between gap-3 rounded-xl bg-muted/35 px-3 py-2.5">
                    <div class="tabular-nums">
                      <p class="text-xs text-muted-foreground">
                        {{ t('referral.columns.rewardAmount') }}
                      </p>
                      <p
                        class="mt-0.5 text-sm font-semibold"
                        :class="item.paid_reward_usd > 0 ? 'text-primary' : 'text-muted-foreground'"
                      >
                        {{ formatUsd(item.paid_reward_usd) }}
                      </p>
                      <p
                        v-if="item.pending_reward_usd > 0"
                        class="mt-0.5 text-xs text-muted-foreground"
                      >
                        {{ t('referral.pendingHint', { amount: formatUsd(item.pending_reward_usd) }) }}
                      </p>
                    </div>
                    <Button
                      v-if="item.reward_count > 0"
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-8 gap-0.5 px-2 text-xs text-primary"
                      @click="openInviteeRewards(item)"
                    >
                      <span>{{ t('referral.detailCount', { count: item.reward_count }) }}</span>
                      <ChevronRight
                        class="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </Button>
                    <span
                      v-else
                      class="text-xs text-muted-foreground"
                    >
                      {{ t('referral.noRewardsForInvitee') }}
                    </span>
                  </div>
                </article>
              </div>
            </template>
          </template>

          <!-- Tab 2: 返利明细 -->
          <template v-else>
            <div
              v-if="rewards.length === 0"
              class="flex flex-col items-center gap-2.5 px-5 py-14 text-center"
            >
              <span class="flex h-11 w-11 items-center justify-center rounded-2xl bg-muted/60 text-muted-foreground">
                <Gift
                  class="h-5 w-5"
                  aria-hidden="true"
                />
              </span>
              <p class="text-sm font-medium text-foreground">
                {{ hasRewardFilters ? t('referral.empty.noMatchingRewards') : t('referral.empty.noRewards') }}
              </p>
              <p class="max-w-md text-xs leading-relaxed text-muted-foreground">
                {{ hasRewardFilters ? t('referral.empty.noMatchingRewardsDesc') : t('referral.empty.noRewardsDesc') }}
              </p>
            </div>

            <template v-else>
              <div class="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow class="bg-muted/25 hover:bg-muted/25">
                      <TableHead class="pl-6">
                        {{ t('referral.columns.invitee') }}
                      </TableHead>
                      <TableHead>
                        {{ t('referral.columns.rewardType') }}
                      </TableHead>
                      <TableHead class="text-right">
                        {{ t('referral.columns.orderAmount') }}
                      </TableHead>
                      <TableHead class="text-right">
                        {{ t('referral.columns.rewardAmount') }}
                      </TableHead>
                      <TableHead>
                        {{ t('referral.columns.rewardStatus') }}
                      </TableHead>
                      <TableHead class="pr-6 text-right">
                        {{ t('referral.columns.createdAt') }}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow
                      v-for="item in rewards"
                      :key="item.id"
                    >
                      <TableCell class="py-3.5 pl-6">
                        <div class="flex items-center gap-2.5">
                          <span
                            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                            aria-hidden="true"
                          >
                            {{ userInitial(displayInviteeName(item.invitee_username)) }}
                          </span>
                          <span class="truncate font-medium text-foreground">
                            {{ displayInviteeName(item.invitee_username) }}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell class="font-medium text-foreground">
                        {{ formatRewardType(item.reward_type) }}
                      </TableCell>
                      <TableCell class="text-right text-muted-foreground tabular-nums">
                        {{ item.order_amount_usd != null ? formatUsd(item.order_amount_usd) : '—' }}
                      </TableCell>
                      <TableCell class="text-right tabular-nums">
                        <p
                          class="font-semibold"
                          :class="rewardAmountClass(item.status)"
                        >
                          {{ formatRewardSignedAmount(item) }}
                        </p>
                        <p
                          v-if="item.reversed_amount_usd > 0"
                          class="mt-0.5 text-xs text-muted-foreground"
                        >
                          {{ item.status === 'reversed' ? t('referral.fullyReversedHint') : t('referral.reversedSubtext', { amount: formatUsd(item.reversed_amount_usd) }) }}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge :variant="rewardBadgeVariant(item.status)">
                          {{ formatRewardStatus(item.status) }}
                        </Badge>
                      </TableCell>
                      <TableCell class="whitespace-nowrap pr-6 text-right text-xs text-muted-foreground tabular-nums">
                        {{ formatTimestamp(item.created_at_unix_secs) }}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>

              <!-- 移动端返利明细卡片 -->
              <div class="divide-y divide-border/60 md:hidden">
                <article
                  v-for="item in rewards"
                  :key="item.id"
                  class="space-y-2.5 p-4"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <p class="truncate text-sm font-medium text-foreground">
                        {{ displayInviteeName(item.invitee_username) }}
                      </p>
                      <p class="text-xs text-muted-foreground">
                        {{ formatRewardType(item.reward_type) }}
                      </p>
                    </div>
                    <Badge
                      class="shrink-0"
                      :variant="rewardBadgeVariant(item.status)"
                    >
                      {{ formatRewardStatus(item.status) }}
                    </Badge>
                  </div>
                  <div class="flex items-baseline justify-between gap-2 pt-1 tabular-nums">
                    <span class="text-xs text-muted-foreground">{{ formatTimestamp(item.created_at_unix_secs) }}</span>
                    <div class="text-right">
                      <span
                        class="text-base font-semibold"
                        :class="rewardAmountClass(item.status)"
                      >
                        {{ formatRewardSignedAmount(item) }}
                      </span>
                      <p
                        v-if="item.reversed_amount_usd > 0"
                        class="text-xs text-muted-foreground"
                      >
                        {{ item.status === 'reversed' ? t('referral.fullyReversedHint') : t('referral.reversedSubtext', { amount: formatUsd(item.reversed_amount_usd) }) }}
                      </p>
                    </div>
                  </div>
                </article>
              </div>
            </template>
          </template>

          <Pagination
            v-if="activeListTotal > 0 && !activeListError"
            :current="activePage"
            :total="activeListTotal"
            :page-size="activePageSize"
            :page-size-options="[10, 20, 50]"
            @update:current="handlePageChange"
            @update:page-size="handlePageSizeChange"
          />
        </TabsContent>
      </TabsRoot>
    </template>

    <Card
      v-else
      class="space-y-3 p-6"
    >
      <p class="text-sm text-muted-foreground">
        {{ t('ui.referralDataIsCurrentlyUnavailable') }}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        class="gap-2"
        @click="loadReferralDashboard"
      >
        <RefreshCw
          class="h-4 w-4"
          aria-hidden="true"
        /> {{ t('ui.reload') }}
      </Button>
    </Card>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { routerKey } from 'vue-router'
import { ChevronRight, Copy, Gift, Loader2, RefreshCw, Search, Users, X } from 'lucide-vue-next'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'radix-vue'
import {
  referralApi,
  type ReferralDashboardResponse,
  type UserReferralInviteItem,
  type UserReferralRewardItem,
} from '@/api/referrals'
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  Pagination,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui'
import { useClipboard } from '@/composables/useClipboard'
import { useToast } from '@/composables/useToast'
import { getI18nLocale, useI18n } from '@/i18n'

const { t } = useI18n()
const router = inject(routerKey, null)
const { copyToClipboard } = useClipboard()
const { error: showError } = useToast()

const dashboard = ref<ReferralDashboardResponse | null>(null)
const loading = ref(false)

const referralTabs = ['invites', 'rewards'] as const
type ReferralTab = (typeof referralTabs)[number]
const activeTab = ref<ReferralTab>('invites')
const rewardsTab = ref<InstanceType<typeof TabsTrigger> | null>(null)
const searchQuery = ref('')
const inviteFirstPaidFilter = ref<'all' | 'true' | 'false'>('all')
const rewardStatusFilter = ref<'all' | 'applied' | 'pending' | 'reversed'>('all')
const selectedInvitee = ref<{ referralId: string; name: string } | null>(null)

const invites = ref<UserReferralInviteItem[]>([])
const invitesTotal = ref(0)
const invitesPage = ref(1)
const invitesPageSize = ref(10)
const invitesLoading = ref(false)
const invitesError = ref('')

const rewards = ref<UserReferralRewardItem[]>([])
const rewardsTotal = ref(0)
const rewardsLoaded = ref(false)
const rewardsUnfilteredTotal = ref<number | null>(null)
const rewardsPage = ref(1)
const rewardsPageSize = ref(10)
const rewardsLoading = ref(false)
const rewardsError = ref('')

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null
let invitesRequestSeq = 0
let rewardsRequestSeq = 0

// 后端默认返回相对路径，分享时需补全当前站点的协议、域名和端口。
const invitationLink = computed(() => dashboard.value
  ? new URL(dashboard.value.invitation_link, window.location.origin).href
  : '')

const hasInviteFilters = computed(() =>
  searchQuery.value.trim().length > 0 || inviteFirstPaidFilter.value !== 'all'
)

const hasRewardFilters = computed(() =>
  searchQuery.value.trim().length > 0
  || rewardStatusFilter.value !== 'all'
  || selectedInvitee.value !== null
)

const invitesBadgeCount = computed(() => dashboard.value?.summary.total_invites ?? invitesTotal.value)

const rewardsBadgeCount = computed(() => {
  if (rewardsUnfilteredTotal.value !== null) return rewardsUnfilteredTotal.value
  return rewardsLoaded.value ? rewardsTotal.value : null
})

const activeListLoading = computed(() =>
  activeTab.value === 'invites' ? invitesLoading.value : rewardsLoading.value
)

const activeListError = computed(() =>
  activeTab.value === 'invites' ? invitesError.value : rewardsError.value
)

const activeListTotal = computed(() =>
  activeTab.value === 'invites' ? invitesTotal.value : rewardsTotal.value
)

const activePage = computed(() =>
  activeTab.value === 'invites' ? invitesPage.value : rewardsPage.value
)

const activePageSize = computed(() =>
  activeTab.value === 'invites' ? invitesPageSize.value : rewardsPageSize.value
)

function selectInvitationLink(event: FocusEvent) {
  ;(event.target as HTMLInputElement).select()
}

function openWalletCenter(event: MouseEvent) {
  if (router) {
    event.preventDefault()
    void router.push('/dashboard/wallet')
  }
}

function formatUsd(value: number): string {
  return `$${Number(value || 0).toFixed(2)}`
}

function formatTimestamp(unixSecs?: number | null): string {
  if (!unixSecs) return '—'
  return new Date(unixSecs * 1000).toLocaleString(getI18nLocale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function displayInviteeName(username?: string | null): string {
  const trimmed = username?.trim()
  return trimmed || t('ui.unnamedUser')
}

function userInitial(name: string): string {
  return Array.from(name)[0]?.toLocaleUpperCase() || '?'
}

function formatRewardType(type: string): string {
  if (type === 'percent') return t('referral.rewardType.percent')
  if (type === 'headcount') return t('referral.rewardType.headcount')
  return type
}

function formatRewardStatus(status: string): string {
  if (status === 'applied') return t('referral.status.applied')
  if (status === 'reversed') return t('referral.status.reversed')
  return t('referral.status.pending')
}

function rewardBadgeVariant(status: string): 'success' | 'warning' | 'outline' | 'secondary' {
  if (status === 'applied') return 'success'
  if (status === 'pending') return 'warning'
  if (status === 'reversed') return 'outline'
  return 'secondary'
}

function rewardAmountClass(status: string): string {
  if (status === 'applied') return 'text-primary'
  if (status === 'pending') return 'text-amber-700 dark:text-amber-400'
  return 'text-muted-foreground'
}

function formatRewardSignedAmount(item: UserReferralRewardItem): string {
  const prefix = item.status === 'reversed' ? '-' : '+'
  return `${prefix}${formatUsd(item.amount_usd)}`
}

async function loadInvites() {
  const seq = ++invitesRequestSeq
  invitesLoading.value = true
  invitesError.value = ''
  try {
    const firstPaid = inviteFirstPaidFilter.value === 'all'
      ? undefined
      : inviteFirstPaidFilter.value === 'true'
    const response = await referralApi.getMyReferralInvites({
      search: searchQuery.value.trim() || undefined,
      first_paid: firstPaid,
      limit: invitesPageSize.value,
      offset: (invitesPage.value - 1) * invitesPageSize.value,
    })
    if (seq !== invitesRequestSeq) return
    invites.value = response?.items ?? []
    invitesTotal.value = response?.total ?? 0
  } catch {
    if (seq !== invitesRequestSeq) return
    invites.value = []
    invitesTotal.value = 0
    invitesError.value = t('referral.loadInvitesFailed')
  } finally {
    if (seq === invitesRequestSeq) {
      invitesLoading.value = false
    }
  }
}

async function loadRewards() {
  const seq = ++rewardsRequestSeq
  rewardsLoading.value = true
  rewardsError.value = ''
  const unfiltered = !hasRewardFilters.value
  try {
    const response = await referralApi.getMyReferralRewards({
      search: searchQuery.value.trim() || undefined,
      referral_id: selectedInvitee.value?.referralId,
      status: rewardStatusFilter.value === 'all' ? undefined : rewardStatusFilter.value,
      limit: rewardsPageSize.value,
      offset: (rewardsPage.value - 1) * rewardsPageSize.value,
    })
    if (seq !== rewardsRequestSeq) return
    rewards.value = response?.items ?? []
    rewardsTotal.value = response?.total ?? 0
    rewardsLoaded.value = true
    if (unfiltered) {
      rewardsUnfilteredTotal.value = rewardsTotal.value
    }
  } catch {
    if (seq !== rewardsRequestSeq) return
    rewards.value = []
    rewardsTotal.value = 0
    rewardsError.value = t('referral.loadRewardsFailed')
  } finally {
    if (seq === rewardsRequestSeq) {
      rewardsLoading.value = false
    }
  }
}

async function loadReferralDashboard() {
  loading.value = true
  try {
    dashboard.value = await referralApi.getMyReferral()
  } catch {
    dashboard.value = null
    showError(t('ui.failedToLoadReferralData'))
    return
  } finally {
    loading.value = false
  }

  void Promise.all([loadInvites(), loadRewards()])
}

function switchTab(nextTab: ReferralTab) {
  if (activeTab.value === nextTab) return
  activeTab.value = nextTab
  if (nextTab === 'invites') {
    selectedInvitee.value = null
    invitesPage.value = 1
    void loadInvites()
  } else {
    rewardsPage.value = 1
    void loadRewards()
  }
}

async function openInviteeRewards(item: UserReferralInviteItem) {
  selectedInvitee.value = {
    referralId: item.id,
    name: displayInviteeName(item.invitee_username),
  }
  searchQuery.value = ''
  rewardStatusFilter.value = 'all'
  switchTab('rewards')
  await nextTick()
  rewardsTab.value?.$el.focus()
}

function clearSelectedInvitee() {
  selectedInvitee.value = null
  rewardsPage.value = 1
  void loadRewards()
}

function handleInviteFirstPaidChange(value: string) {
  if (value === 'all' || value === 'true' || value === 'false') {
    inviteFirstPaidFilter.value = value
    applyFilters()
  }
}

function handleRewardStatusChange(value: string) {
  if (value === 'all' || value === 'applied' || value === 'pending' || value === 'reversed') {
    rewardStatusFilter.value = value
    applyFilters()
  }
}

function applyFilters() {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
    searchDebounceTimer = null
  }
  if (activeTab.value === 'invites') {
    invitesPage.value = 1
    void loadInvites()
  } else {
    rewardsPage.value = 1
    void loadRewards()
  }
}

function refreshActiveList() {
  if (activeTab.value === 'invites') {
    void loadInvites()
  } else {
    void loadRewards()
  }
}

function handlePageChange(page: number) {
  if (activeTab.value === 'invites') {
    invitesPage.value = page
    void loadInvites()
  } else {
    rewardsPage.value = page
    void loadRewards()
  }
}

function handlePageSizeChange(size: number) {
  if (activeTab.value === 'invites') {
    invitesPageSize.value = size
    invitesPage.value = 1
    void loadInvites()
  } else {
    rewardsPageSize.value = size
    rewardsPage.value = 1
    void loadRewards()
  }
}

watch(searchQuery, () => {
  if (!dashboard.value) return
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
  }
  searchDebounceTimer = setTimeout(() => {
    applyFilters()
  }, 250)
})

onBeforeUnmount(() => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
  }
})

onMounted(() => {
  void loadReferralDashboard()
})
</script>
