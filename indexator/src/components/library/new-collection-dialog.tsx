"use client";

import { useRouter } from "next/navigation";
import { FolderPlus } from "lucide-react";

import { Button, toast } from "@/components/ui";
import { createCollectionAction } from "@/lib/social/actions";

import { CollectionFormDialog } from "./collection-form";

/** "New collection": creates it, then opens it so the user can add indices right away. */
export function NewCollectionDialog() {
  const router = useRouter();
  return (
    <CollectionFormDialog
      trigger={
        <Button leadingIcon={<FolderPlus aria-hidden />}>New collection</Button>
      }
      title="New collection"
      description="Group indices you want to keep together. You can add indices after creating it."
      submitLabel="Create collection"
      initial={{ name: "", description: "", isPublic: false }}
      onSubmit={async (values) => {
        const result = await createCollectionAction({
          name: values.name,
          description: values.description,
          isPublic: values.isPublic,
        });
        if (result.ok) {
          toast.success(`Created “${result.name}”`);
          router.push(`/collections/${result.id}`);
        }
        return result;
      }}
    />
  );
}
