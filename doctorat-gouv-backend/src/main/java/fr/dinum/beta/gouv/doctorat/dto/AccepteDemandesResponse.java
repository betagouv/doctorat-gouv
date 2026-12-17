package fr.dinum.beta.gouv.doctorat.dto;

/**
 * Droits du directeur de thèse connecté sur un sujet / une offre (ticket 235).
 * Renvoyé uniquement s'il en est propriétaire (sinon 404) ; {@code accepteDemandes}
 * null signifie que les demandes sont ouvertes (ancien sujet jamais fermé).
 */
public class AccepteDemandesResponse {

    private boolean peutGerer;
    private Boolean accepteDemandes;

    public AccepteDemandesResponse() {}

    public AccepteDemandesResponse(boolean peutGerer, Boolean accepteDemandes) {
        this.peutGerer = peutGerer;
        this.accepteDemandes = accepteDemandes;
    }

    public boolean isPeutGerer() { return peutGerer; }
    public void setPeutGerer(boolean peutGerer) { this.peutGerer = peutGerer; }

    public Boolean getAccepteDemandes() { return accepteDemandes; }
    public void setAccepteDemandes(Boolean accepteDemandes) { this.accepteDemandes = accepteDemandes; }
}
