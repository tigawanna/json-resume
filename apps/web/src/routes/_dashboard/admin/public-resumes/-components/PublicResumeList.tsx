import { ADMIN_LIST_PER_PAGE } from "@/components/pagination/constants";
import { ResourceCardActions } from "@/components/resource-card";
import { usePageSearchQuery } from "@/components/search/use-page-search-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  myPublicResumesListQueryOptions,
  publicResumeKeys,
} from "@/data-access-layer/public-resume/query-options";
import { RouterPendingComponent } from "@/lib/tanstack/router/RouterPendingComponent";
import {
  publicResumeControllerRename,
  publicResumeControllerUnpublishById,
} from "@/services/nest/client";
import type { PublicResumeListItemDto } from "@/services/nest/generated/models";
import { unwrapUnknownError } from "@/utils/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { Check, Copy, ExternalLink, FileText, Globe, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EventSourcedListScaffold } from "../../../-components/EventSourcedListScaffold";
import { LibraryEmpty } from "../../../-components/LibraryEmpty";
import { LibraryEntityCard, LibraryEntityCardGrid } from "../../../-components/LibraryEntityCard";
import { totalPagesFromCount } from "../../../-utils/list-query";
import { eventSourcedListSearchSchema } from "../../../-utils/list-search";

const ROUTE_ID = "/_dashboard/admin/public-resumes/" as const;
const routeApi = getRouteApi(ROUTE_ID);

function publicResumeUrl(id: string): string {
  if (typeof window === "undefined") return `/r/${id}`;
  return `${window.location.origin}/r/${id}`;
}

export function PublicResumeList() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const search = eventSourcedListSearchSchema.parse(routeApi.useSearch());
  const { page = 1, q = "" } = search;
  const { clearSearch } = usePageSearchQuery(ROUTE_ID);
  const keyword = q.trim();
  const [renaming, setRenaming] = useState<PublicResumeListItemDto | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const listQuery = useQuery(
    myPublicResumesListQueryOptions({
      keyword: keyword || undefined,
      page,
      limit: ADMIN_LIST_PER_PAGE,
    }),
  );

  const unpublishMutation = useMutation({
    mutationFn: async (id: string) => publicResumeControllerUnpublishById({ path: { id } }),
    onSuccess(_data, id) {
      toast.success("Unpublished");
      qc.removeQueries({ queryKey: publicResumeKeys.byId(id) });
    },
    onError(err: unknown) {
      toast.error("Could not unpublish", {
        description: unwrapUnknownError(err).message,
      });
    },
    meta: { invalidates: [publicResumeKeys.all] },
  });

  const renameMutation = useMutation({
    mutationFn: async (input: { id: string; title: string }) =>
      publicResumeControllerRename({ path: { id: input.id }, body: { title: input.title } }),
    onSuccess() {
      toast.success("Title updated");
      setRenaming(null);
    },
    onError(err: unknown) {
      toast.error("Could not rename", {
        description: unwrapUnknownError(err).message,
      });
    },
    meta: { invalidates: [publicResumeKeys.all] },
  });

  async function handleCopy(id: string) {
    try {
      await navigator.clipboard.writeText(publicResumeUrl(id));
      setCopiedId(id);
      toast.success("Link copied");
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch (err: unknown) {
      toast.error("Could not copy link", {
        description: unwrapUnknownError(err).message,
      });
    }
  }

  const items = listQuery.data?.items ?? [];
  const totalItems = listQuery.data?.total ?? 0;
  const totalPages = totalPagesFromCount(totalItems);
  const hasSearch = keyword.length > 0;

  const renameDialog = (
    <Dialog
      open={Boolean(renaming)}
      onOpenChange={(open) => {
        if (!open) setRenaming(null);
      }}>
      <DialogContent className="sm:max-w-md" data-test="rename-public-resume-dialog">
        <DialogHeader>
          <DialogTitle>Rename public listing</DialogTitle>
          <DialogDescription>
            Choose the name shown for this résumé on its public listing.
          </DialogDescription>
        </DialogHeader>
        <Input
          value={renameTitle}
          onChange={(e) => setRenameTitle(e.target.value)}
          placeholder="Listing title"
          data-test="rename-public-resume-input"
        />
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="ghost">
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="button"
            disabled={!renameTitle.trim() || renameMutation.isPending}
            onClick={() => {
              if (!renaming) return;
              void renameMutation.mutateAsync({
                id: renaming.id,
                title: renameTitle.trim(),
              });
            }}
            data-test="rename-public-resume-save">
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  if (listQuery.isLoading) {
    return (
      <EventSourcedListScaffold
        routeID={ROUTE_ID}
        title="Public résumés"
        description="Every published snapshot. Anyone with a link can still open /r/:id."
        searchPlaceholder="Search public résumés…"
        dataTest="public-resumes-list-page">
        <RouterPendingComponent />
        {renameDialog}
      </EventSourcedListScaffold>
    );
  }

  if (items.length === 0) {
    return (
      <EventSourcedListScaffold
        routeID={ROUTE_ID}
        title="Public résumés"
        description="Every published snapshot. Anyone with a link can still open /r/:id."
        searchPlaceholder="Search public résumés…"
        totalPages={0}
        dataTest="public-resumes-list-page">
        <LibraryEmpty
          icon={Globe}
          title="No public résumés"
          description="Published snapshots appear here after someone uses Make public on a résumé."
          hasSearch={hasSearch}
          onClearSearch={clearSearch}
          dataTest="public-resumes-empty"
        />
        {renameDialog}
      </EventSourcedListScaffold>
    );
  }

  return (
    <EventSourcedListScaffold
      routeID={ROUTE_ID}
      title="Public résumés"
      description="Every published snapshot. Anyone with a link can still open /r/:id."
      searchPlaceholder="Search public résumés…"
      totalPages={totalPages}
      dataTest="public-resumes-list-page">
      <LibraryEntityCardGrid dataTest="public-resumes-table">
        {items.map((row) => (
          <LibraryEntityCard
            key={row.id}
            id={row.id}
            icon={Globe}
            title={row.title}
            subtitle={row.headline || undefined}
            updatedAt={new Date(row.updatedAt).getTime()}
            identity={<span className="font-mono text-[11px]">{row.id}</span>}
            onClick={() => {
              window.open(`/r/${row.id}`, "_blank", "noopener,noreferrer");
            }}
            actions={
              <ResourceCardActions label="Public résumé actions">
                <DropdownMenuItem
                  onSelect={() => void handleCopy(row.id)}
                  data-test="public-resume-copy-btn">
                  {copiedId === row.id ? (
                    <Check className="text-muted-foreground" />
                  ) : (
                    <Copy className="text-muted-foreground" />
                  )}
                  Copy link
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    window.open(`/r/${row.id}`, "_blank", "noopener,noreferrer");
                  }}
                  data-test="public-resume-open-btn">
                  <ExternalLink className="text-muted-foreground" /> Open public page
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    void navigate({
                      to: "/resumes/$resumeId",
                      params: { resumeId: row.sourceResumeId },
                      search: { tab: "edit" },
                    })
                  }
                  data-test="public-resume-source-btn">
                  <FileText className="text-muted-foreground" /> Open source résumé
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    setRenaming(row);
                    setRenameTitle(row.title);
                  }}
                  data-test="public-resume-rename-btn">
                  <Pencil className="text-muted-foreground" /> Rename
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={unpublishMutation.isPending}
                  onSelect={() => void unpublishMutation.mutateAsync(row.id)}
                  data-test="public-resume-unpublish-btn">
                  <Trash2 /> Unpublish
                </DropdownMenuItem>
              </ResourceCardActions>
            }
          />
        ))}
      </LibraryEntityCardGrid>
      {renameDialog}
    </EventSourcedListScaffold>
  );
}
