package com.vistara.meta;

public record BranchDto(
        String code,
        String name,
        String label,
        int displayOrder
) {
    public static BranchDto from(Branch branch) {
        return new BranchDto(branch.getCode(), branch.getName(), branch.getLabel(), branch.getDisplayOrder());
    }
}
