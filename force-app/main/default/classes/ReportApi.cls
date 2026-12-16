/**
 * @description Small helpers shared by the services that change reports through the Analytics REST API.
 */
public with sharing class ReportApi {
  /** @description The base address for one report. The report id is added to the end. */
  public static final String ENDPOINT = 'callout:Report_Manager_Self/services/data/v68.0/analytics/reports/';

  /**
   * @description Removes repeated ids, keeping the order.
   * @param reportIds The ids sent by the screen.
   * @return The unique ids, or null if any entry is not a report id.
   */
  public static List<Id> uniqueReportIds(List<Id> reportIds) {
    Set<Id> seen = new Set<Id>();
    List<Id> unique = new List<Id>();
    for (Id reportId : reportIds) {
      if (
        reportId == null ||
        reportId.getSobjectType() != Schema.Report.SObjectType
      ) {
        return null;
      }
      if (seen.add(reportId)) {
        unique.add(reportId);
      }
    }
    return unique;
  }

  /**
   * @description Reads the reason out of a failed response.
   * @param res The response from Salesforce.
   * @return Salesforce's own message, or the status code if there is none.
   */
  public static String errorMessage(HttpResponse res) {
    String fallback = 'Salesforce returned status ' + res.getStatusCode() + '.';
    try {
      String message = firstMessage(JSON.deserializeUntyped(res.getBody()));
      return message == null ? fallback : message;
    } catch (JSONException ignored) {
      // The body was not JSON, so use the plain status message.
      return fallback;
    }
  }

  // Salesforce answers errors with a JSON list like [{"errorCode":"...","message":"..."}].
  private static String firstMessage(Object parsed) {
    if (
      !(parsed instanceof List<Object>) || ((List<Object>) parsed).isEmpty()
    ) {
      return null;
    }
    Object first = ((List<Object>) parsed)[0];
    if (!(first instanceof Map<String, Object>)) {
      return null;
    }
    Object message = ((Map<String, Object>) first).get('message');
    return message == null ? null : String.valueOf(message);
  }
}
