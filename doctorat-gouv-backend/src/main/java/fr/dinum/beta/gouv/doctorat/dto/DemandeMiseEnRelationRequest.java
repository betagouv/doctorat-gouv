package fr.dinum.beta.gouv.doctorat.dto;

public class DemandeMiseEnRelationRequest {

    private long idPropositionThese;
    private String motivations;
    private Boolean rgpdConsent;

    /** CV du profil à joindre à cette demande (snapshot). */
    private Boolean cvSelectionne;

    /** Index des pièces du profil à joindre à cette demande (snapshot). */
    private java.util.List<Integer> piecesSelectionnees;

    public long getIdPropositionThese() {
        return idPropositionThese;
    }

    public void setIdPropositionThese(long idPropositionThese) {
        this.idPropositionThese = idPropositionThese;
    }

    public String getMotivations() {
        return motivations;
    }

    public void setMotivations(String motivations) {
        this.motivations = motivations;
    }

    public Boolean getRgpdConsent() {
        return rgpdConsent;
    }

    public void setRgpdConsent(Boolean rgpdConsent) {
        this.rgpdConsent = rgpdConsent;
    }

    public Boolean getCvSelectionne() {
        return cvSelectionne;
    }

    public void setCvSelectionne(Boolean cvSelectionne) {
        this.cvSelectionne = cvSelectionne;
    }

    public java.util.List<Integer> getPiecesSelectionnees() {
        return piecesSelectionnees;
    }

    public void setPiecesSelectionnees(java.util.List<Integer> piecesSelectionnees) {
        this.piecesSelectionnees = piecesSelectionnees;
    }
}
