"use client";

import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";

import { Button, ConfirmDialog, toast, toastResult } from "@/components/ui";
import { deleteCollectionAction, updateCollectionAction } from "@/lib/social/actions";
import type { CollectionDetail } from "@/lib/social/types";

import { AddIndicesDialog, type AddCandidate } from "./add-indices-dialog";
import { CollectionFormDialog } from "./collection-form";

export interface CollectionOwnerToolsProps {
  collection: Pick<CollectionDetail, "id" | "name" | "description" | "isPublic">;
  candidates: AddCandidate[];
  /** `add` renders only the "Add indices" button (for the empty state). */
  only?: "add";
}

/** The owner's controls on a collection page: add indices, edit details and visibility, delete. */
export function CollectionOwnerTools({ collection, candidates, only }: CollectionOwnerToolsProps) {
  const router = useRouter();
  const add = <AddIndicesDialog collectionId={collection.id} candidates={candidates} />;
  if (only === "add") return add;

  return (
    <>
      {add}
      <CollectionFormDialog
        trigger={
          <Button variant="outline" leadingIcon={<Pencil aria-hidden />}>
            Edit
          </Button>
        }
        title="Edit collection"
        description="Rename it, describe it or change who can see it."
        submitLabel="Save changes"
        initial={{
          name: collection.name,
          description: collection.description,
          isPublic: collection.isPublic,
        }}
        onSubmit={async (values) => {
          const result = await updateCollectionAction({
            id: collection.id,
            name: values.name,
            description: values.description,
            isPublic: values.isPublic,
          });
          if (result.ok) {
            toast.success(
              result.isPublic !== collection.isPublic
                ? result.isPublic
                  ? "The collection is now public"
                  : "The collection is now private"
                : "Collection updated",
            );
            router.refresh();
          }
          return result;
        }}
      />
      <ConfirmDialog
        title={`Delete “${collection.name}”?`}
        description="The collection is removed for good. The indices in it are not affected."
        confirmLabel="Delete collection"
        tone="danger"
        onConfirm={async () => {
          const result = await deleteCollectionAction({ id: collection.id });
          if (!toastResult(result, "Collection deleted")) return false;
          router.push("/library?tab=collections");
          return true;
        }}
        trigger={
          <Button variant="ghost" leadingIcon={<Trash2 aria-hidden />}>
            Delete
          </Button>
        }
      />
    </>
  );
}
