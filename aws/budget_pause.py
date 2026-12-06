"""Pause workout processing after an AWS Budgets notification."""
import os

import boto3


def handler(event, context):
    topic = os.environ["BUDGET_TOPIC"]
    if not any(record.get("Sns", {}).get("TopicArn") == topic for record in event.get("Records", [])):
        return
    boto3.client("lambda").put_function_concurrency(
        FunctionName=os.environ["WORKOUT_FUNCTION"], ReservedConcurrentExecutions=0
    )
    boto3.client("lambda").put_function_concurrency(
        FunctionName=os.environ["REPORT_FUNCTION"], ReservedConcurrentExecutions=0
    )
