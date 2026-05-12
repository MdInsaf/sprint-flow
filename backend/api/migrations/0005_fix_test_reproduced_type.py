from django.db import migrations


def get_test_reproduced_type(schema_editor):
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT data_type
            FROM information_schema.columns
            WHERE table_name = 'tasks'
              AND column_name = 'test_reproduced';
            """
        )
        row = cursor.fetchone()
    return row[0] if row else None


def force_test_reproduced_to_integer(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    column_type = get_test_reproduced_type(schema_editor)
    if column_type == "boolean":
        schema_editor.execute(
            """
            ALTER TABLE tasks
            ALTER COLUMN test_reproduced
            TYPE integer
            USING CASE
                WHEN test_reproduced IS TRUE THEN 1
                WHEN test_reproduced IS FALSE THEN 0
                ELSE 0
            END;
            """
        )
    elif column_type != "integer":
        schema_editor.execute(
            """
            ALTER TABLE tasks
            ALTER COLUMN test_reproduced
            TYPE integer
            USING COALESCE(test_reproduced::integer, 0);
            """
        )
    schema_editor.execute("UPDATE tasks SET test_reproduced = 0 WHERE test_reproduced IS NULL;")
    schema_editor.execute(
        """
        ALTER TABLE tasks
        ALTER COLUMN test_reproduced
        SET DEFAULT 0;
        """
    )
    schema_editor.execute(
        """
        ALTER TABLE tasks
        ALTER COLUMN test_reproduced
        SET NOT NULL;
        """
    )


def reverse_force_test_reproduced_to_integer(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    column_type = get_test_reproduced_type(schema_editor)
    if column_type != "boolean":
        schema_editor.execute(
            """
            ALTER TABLE tasks
            ALTER COLUMN test_reproduced
            TYPE boolean
            USING CASE
                WHEN test_reproduced::integer <> 0 THEN TRUE
                ELSE FALSE
            END;
            """
        )
    schema_editor.execute(
        """
        ALTER TABLE tasks
        ALTER COLUMN test_reproduced
        SET DEFAULT FALSE;
        """
    )
    schema_editor.execute(
        """
        ALTER TABLE tasks
        ALTER COLUMN test_reproduced
        SET NOT NULL;
        """
    )


class Migration(migrations.Migration):
    """
    Align the database column type of Task.test_reproduced with the model.
    Some environments still have this column as BOOLEAN, which rejects integer
    inserts. This migration forces it to INTEGER while preserving data.
    """

    dependencies = [
        ("api", "0004_alter_task_test_reproduced"),
    ]

    operations = [
        migrations.RunPython(
            force_test_reproduced_to_integer,
            reverse_force_test_reproduced_to_integer,
        ),
    ]
