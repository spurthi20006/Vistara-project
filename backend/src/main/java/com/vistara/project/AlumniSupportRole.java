package com.vistara.project;

public enum AlumniSupportRole {
    MENTORED_BY("Mentored by"),
    GUIDED_BY("Guided by"),
    FUNDED_BY("Funded by");

    private final String label;

    AlumniSupportRole(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }
}
